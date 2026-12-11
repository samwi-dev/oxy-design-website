// Unit test for worker/retention.ts against the real schema (migrations/*.sql)
// in an in-memory SQLite, through a small D1 / R2 stand-in.
// Run: npm run test:retention   (Node >= 22.18: strips the .ts types itself)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { purgeExpired, cutoffFor, BATCH, MAX_BATCHES } from '../worker/retention.ts';

const NOW = new Date('2026-12-11T03:17:00Z');
const DAY = 86_400_000;
const iso = (d) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const daysAgo = (n, extraMs = 0) => iso(new Date(NOW.getTime() - n * DAY - extraMs));

function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync('migrations').sort()) db.exec(readFileSync(`migrations/${f}`, 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
  });
  return { raw: db, prepare: (sql) => stmt(sql), batch: async (s) => Promise.all(s.map((x) => x.run())) };
}

function r2() {
  const objects = new Set();
  return { objects, put: (k) => objects.add(k), delete: async (keys) => [keys].flat().forEach((k) => objects.delete(k)) };
}

function seed(db, bucket, createdAt, nFiles = 1) {
  const { id } = db.raw
    .prepare("INSERT INTO inquiries (created_at, name, email, inquiry_type, message) VALUES (?, 'n', 'a@b.co', 'other', 'm') RETURNING id")
    .get(createdAt);
  for (let i = 1; i <= nFiles; i++) {
    const key = `inquiries/${id}/${i}-f.pdf`;
    bucket.put(key);
    db.raw.prepare('INSERT INTO inquiry_files (inquiry_id, r2_key, filename, size, created_at) VALUES (?, ?, ?, 1, ?)').run(id, key, 'f.pdf', createdAt);
  }
  return id;
}

const count = (db, t) => db.raw.prepare(`SELECT count(*) n FROM ${t}`).get().n;

test('cutoff is exactly 365 days back, in the created_at format', () => {
  assert.equal(cutoffFor(NOW), '2025-12-11T03:17:00Z');
});

test('deletes only rows and objects older than 365 days', async () => {
  const db = d1(), bucket = r2();
  const old1 = seed(db, bucket, daysAgo(400), 2);
  const old2 = seed(db, bucket, daysAgo(365, 1000), 0); // 1 s past the cutoff, no files
  const edge = seed(db, bucket, daysAgo(365), 1); // exactly 365 days: kept
  const fresh = seed(db, bucket, daysAgo(10), 3);
  const r = await purgeExpired(db, bucket, NOW);
  assert.deepEqual(r, { cutoff: '2025-12-11T03:17:00Z', inquiries: 2, files: 2, objects: 2, more: false });
  const left = db.raw.prepare('SELECT id FROM inquiries ORDER BY id').all().map((x) => x.id);
  assert.deepEqual(left, [edge, fresh]);
  assert.equal(count(db, 'inquiry_files'), 4);
  assert.ok(![...bucket.objects].some((k) => k.startsWith(`inquiries/${old1}/`) || k.startsWith(`inquiries/${old2}/`)));
  assert.equal(bucket.objects.size, 4);
});

test('nothing to do: zero counts, no changes', async () => {
  const db = d1(), bucket = r2();
  seed(db, bucket, daysAgo(1), 1);
  assert.deepEqual(await purgeExpired(db, bucket, NOW), { cutoff: cutoffFor(NOW), inquiries: 0, files: 0, objects: 0, more: false });
  assert.equal(count(db, 'inquiries'), 1);
  assert.equal(bucket.objects.size, 1);
});

test('stops after MAX_BATCHES x BATCH and reports more', async () => {
  const db = d1(), bucket = r2();
  const total = BATCH * MAX_BATCHES + 7;
  for (let i = 0; i < total; i++) seed(db, bucket, daysAgo(500), 0);
  const first = await purgeExpired(db, bucket, NOW);
  assert.equal(first.inquiries, BATCH * MAX_BATCHES);
  assert.equal(first.more, true);
  const second = await purgeExpired(db, bucket, NOW);
  assert.deepEqual([second.inquiries, second.more], [7, false]);
});

test('R2 delete failure leaves D1 rows for the next run', async () => {
  const db = d1(), bucket = r2();
  seed(db, bucket, daysAgo(400), 1);
  bucket.delete = async () => { throw new Error('r2 down'); };
  await assert.rejects(purgeExpired(db, bucket, NOW));
  assert.equal(count(db, 'inquiries'), 1);
  assert.equal(count(db, 'inquiry_files'), 1);
});
