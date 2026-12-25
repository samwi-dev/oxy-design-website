// GET/HEAD /media/<key>: videos from the private R2 bucket "oxy-media" (binding
// MEDIA). This handler only ever sees that binding, so the inquiry buckets
// cannot be reached through it. Range requests are required for iOS playback.
// Keys carry a version (-v1), so responses are cached for a year: to change a
// video, upload it under a new key.

const TYPES: Record<string, string> = { mp4: 'video/mp4', webm: 'video/webm', bin: 'application/octet-stream' }; // bin: frame packs
const KEY = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.(mp4|webm|bin)$/;

// One "bytes=a-b" / "a-" / "-n" range. null: ignore the header (send all);
// 'bad': unsatisfiable (416).
export function parseRange(header: string | null, size: number): { offset: number; length: number } | 'bad' | null {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const length = Math.min(Number(m[2]), size);
    return length ? { offset: size - length, length } : 'bad';
  }
  const start = Number(m[1]);
  const end = m[2] ? Number(m[2]) : size - 1;
  if (m[2] && end < start) return null;
  if (start >= size) return 'bad';
  return { offset: start, length: Math.min(end, size - 1) - start + 1 };
}

export async function serveMedia(request: Request, pathname: string, bucket: R2Bucket | undefined): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const key = pathname.slice('/media/'.length);
  const head = bucket && KEY.test(key) ? await bucket.head(key) : null;
  if (!head) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });

  const headers = new Headers({
    'content-type': TYPES[key.split('.').pop()!],
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
    etag: head.httpEtag,
  });
  if (request.headers.get('if-none-match') === head.httpEtag) return new Response(null, { status: 304, headers });

  // Range applies to GET only; a stale If-Range gets the whole file.
  const ifRange = request.headers.get('if-range');
  const range = request.method === 'GET' && (!ifRange || ifRange === head.httpEtag) ? parseRange(request.headers.get('range'), head.size) : null;
  if (range === 'bad') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${head.size}`, 'accept-ranges': 'bytes' } });
  headers.set('content-length', String(range ? range.length : head.size));
  if (range) headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${head.size}`);
  if (request.method === 'HEAD') return new Response(null, { headers });

  const object = await bucket!.get(key, range ? { range } : undefined);
  if (!object) return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
