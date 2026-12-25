// node --test scripts/media-test.mjs : the /media/* route (worker/media.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { serveMedia } from '../worker/media.ts';

const data = new Uint8Array(100).map((_, i) => i);
const bucket = {
  head: async (k) => (k === 'a/clip-v1.mp4' ? { size: data.length, httpEtag: '"e"' } : null),
  get: async (_k, o) => ({ body: o?.range ? data.slice(o.range.offset, o.range.offset + o.range.length) : data }),
};
const run = (path, init) => serveMedia(new Request(`https://x${path}`, init), path, bucket);
const bytes = async (r) => [...new Uint8Array(await r.arrayBuffer())];

test('full file', async () => {
  const r = await run('/media/a/clip-v1.mp4');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'video/mp4');
  assert.equal(r.headers.get('accept-ranges'), 'bytes');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.equal((await bytes(r)).length, 100);
});

test('ranges', async () => {
  for (const [range, cr, first, n] of [['bytes=0-1', 'bytes 0-1/100', 0, 2], ['bytes=90-', 'bytes 90-99/100', 90, 10], ['bytes=-5', 'bytes 95-99/100', 95, 5], ['bytes=50-999', 'bytes 50-99/100', 50, 50]]) {
    const r = await run('/media/a/clip-v1.mp4', { headers: { range } });
    assert.equal(r.status, 206, range);
    assert.equal(r.headers.get('content-range'), cr);
    const b = await bytes(r);
    assert.deepEqual([b[0], b.length], [first, n]);
  }
  const bad = await run('/media/a/clip-v1.mp4', { headers: { range: 'bytes=100-' } });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get('content-range'), 'bytes */100');
});

test('HEAD, 304, methods, unknown keys', async () => {
  const head = await run('/media/a/clip-v1.mp4', { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '100');
  assert.equal(head.body, null);
  assert.equal((await run('/media/a/clip-v1.mp4', { headers: { 'if-none-match': '"e"' } })).status, 304);
  assert.equal((await run('/media/a/clip-v1.mp4', { method: 'POST' })).status, 405);
  for (const p of ['/media/', '/media/inquiries/1/1-a.pdf', '/media/a/../clip-v1.mp4', '/media/a/nope.mp4', '/media/a/nope.bin']) assert.equal((await serveMedia(new Request('https://x/'), p, bucket)).status, 404, p);
});
