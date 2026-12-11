/// <reference types="@cloudflare/workers-types" />
// Retention: inquiries and their files are kept 365 days, then deleted
// (privacy notice, /privacy). Run daily by the cron trigger in wrangler.jsonc.
// Per run at most MAX_BATCHES x BATCH inquiries; the rest wait for the next day.
// Order per batch: R2 objects first, then D1 rows, so a failed R2 delete leaves
// the rows in place and the next run retries them. Every DELETE repeats the
// created_at < cutoff check, so rows newer than 365 days are never touched.
// Backstop: R2 lifecycle rule on oxy-inquiry-uploads, prefix inquiries/, 365 days
// (README「洽詢資料保存期限」).

export const RETENTION_DAYS = 365;
export const BATCH = 50;
export const MAX_BATCHES = 20;

const DAY_MS = 86_400_000;

/** Same format as the created_at default in migrations (no milliseconds), so strings compare in time order. */
export const cutoffFor = (now: Date) => new Date(now.getTime() - RETENTION_DAYS * DAY_MS).toISOString().replace(/\.\d{3}Z$/, 'Z');

export type PurgeResult = { cutoff: string; inquiries: number; files: number; objects: number; more: boolean };

export async function purgeExpired(db: D1Database, bucket: R2Bucket | undefined, now = new Date()): Promise<PurgeResult> {
  const cutoff = cutoffFor(now);
  const out: PurgeResult = { cutoff, inquiries: 0, files: 0, objects: 0, more: false };
  for (let b = 0; b < MAX_BATCHES; b++) {
    const { results } = await db
      .prepare('SELECT id FROM inquiries WHERE created_at < ?1 ORDER BY id LIMIT ?2')
      .bind(cutoff, BATCH)
      .all<{ id: number }>();
    if (!results.length) return out;
    const ids = results.map((r) => r.id);
    const list = JSON.stringify(ids); // bound as one JSON array: json_each, no SQL built from values
    const expired = 'SELECT id FROM inquiries WHERE id IN (SELECT value FROM json_each(?1)) AND created_at < ?2';

    const files = await db
      .prepare(`SELECT r2_key FROM inquiry_files WHERE inquiry_id IN (${expired}) AND r2_key IS NOT NULL`)
      .bind(list, cutoff)
      .all<{ r2_key: string }>();
    const keys = files.results.map((f) => f.r2_key);
    if (keys.length && bucket) await bucket.delete(keys); // BATCH x 5 files max, under R2's 1000 keys per call

    const [f, i] = await db.batch([
      db.prepare(`DELETE FROM inquiry_files WHERE inquiry_id IN (${expired})`).bind(list, cutoff),
      db.prepare('DELETE FROM inquiries WHERE id IN (SELECT value FROM json_each(?1)) AND created_at < ?2').bind(list, cutoff),
    ]);
    out.files += f.meta.changes;
    out.inquiries += i.meta.changes;
    out.objects += bucket ? keys.length : 0;
  }
  out.more = true;
  return out;
}
