/// <reference types="@cloudflare/workers-types" />
// Inquiry attachments, server side: filename cleanup, magic-byte checks, and
// signed time-limited download links for files that are not emailed
// (GET /api/files/<r2 key>?exp=<unix s>&sig=<base64url HMAC-SHA256(key \n exp)>,
// key FILE_LINK_SECRET). Downloads are always attachments, never rendered.

export const LINK_TTL = 7 * 24 * 60 * 60; // seconds

// Readable (Unicode is fine in R2 keys and email) but no path, control,
// zero-width or bidi-override characters; keep the tail so the extension survives.
export const safeName = (name: string) =>
  name
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\\/<>:"|?*%]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(-120) || 'file';

export const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', pdf: 'application/pdf',
  ai: 'application/postscript', eps: 'application/postscript', svg: 'image/svg+xml',
  zip: 'application/zip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const HEIF_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];
const SVG_RE = /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!DOCTYPE svg[^>]*>\s*)*<svg[\s>]/i;

const at = (u: Uint8Array, i: number, s: string) => [...s].every((c, j) => u[i + j] === c.charCodeAt(0));

// Does the file start the way its extension says it should?
export function magicOk(ext: string, buf: ArrayBuffer): boolean {
  const u = new Uint8Array(buf, 0, Math.min(buf.byteLength, 4096));
  const pdf = at(u, 0, '%PDF-');
  const ps = at(u, 0, '%!PS-Adobe');
  const zip = at(u, 0, 'PK\x03\x04') || at(u, 0, 'PK\x05\x06');
  switch (ext) {
    case 'jpg': case 'jpeg': return at(u, 0, '\xff\xd8\xff');
    case 'png': return at(u, 0, '\x89PNG\r\n\x1a\n');
    case 'webp': return at(u, 0, 'RIFF') && at(u, 8, 'WEBP');
    case 'heic': case 'heif': return at(u, 4, 'ftyp') && HEIF_BRANDS.includes(String.fromCharCode(...u.subarray(8, 12)));
    case 'pdf': return pdf;
    case 'ai': return pdf || ps; // AI 9+ is PDF-based, older files are PostScript
    case 'eps': return ps || at(u, 0, '\xc5\xd0\xd3\xc6'); // plain or DOS binary EPS
    case 'svg': return !u.includes(0) && SVG_RE.test(new TextDecoder().decode(u).replace(/^\ufeff/, ''));
    case 'zip': case 'xlsx': case 'docx': return zip; // OOXML is a ZIP container
    default: return false;
  }
}

const enc = new TextEncoder();
const hmacKey = (secret: string) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const keyPath = (key: string) => key.split('/').map(encodeURIComponent).join('/');

export async function signedFileUrl(origin: string, key: string, secret: string) {
  const exp = Math.floor(Date.now() / 1000) + LINK_TTL;
  const sig = b64url(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`${key}\n${exp}`)));
  return `${origin}/api/files/${keyPath(key)}?exp=${exp}&sig=${sig}`;
}

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });

export async function serveFile(request: Request, url: URL, bucket: R2Bucket | undefined, secret: string | undefined) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return text('Method not allowed', 405);
  if (!bucket || !secret) return text('Not found', 404);
  let key: string;
  let sig: Uint8Array;
  try {
    key = url.pathname.slice('/api/files/'.length).split('/').map(decodeURIComponent).join('/');
    sig = unb64url(url.searchParams.get('sig') || '');
  } catch {
    return text('Invalid link', 403);
  }
  const exp = Number(url.searchParams.get('exp'));
  const now = Math.floor(Date.now() / 1000);
  if (!key.startsWith('inquiries/') || !Number.isInteger(exp) || exp > now + LINK_TTL + 60) return text('Invalid link', 403);
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, enc.encode(`${key}\n${exp}`)))) return text('Invalid link', 403);
  if (exp < now) return text('This link has expired', 410);

  const obj = request.method === 'HEAD' ? await bucket.head(key) : await bucket.get(key);
  if (!obj) return text('Not found', 404);
  const filename = key.slice(key.lastIndexOf('/') + 1).replace(/^\d+-/, '');
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return new Response(request.method === 'HEAD' ? null : (obj as R2ObjectBody).body, {
    headers: {
      // Never rendered inline: generic type + attachment + nosniff + sandbox CSP.
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'content-length': String(obj.size),
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cache-control': 'private, no-store',
    },
  });
}
