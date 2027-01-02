/// <reference types="@cloudflare/workers-types" />
// Worker entry (Cloudflare Workers + static assets, see wrangler.jsonc), built by
// the Astro Cloudflare adapter. Runs first on every request (www -> apex 301),
// then hands everything except /api/* and /keystatic to the assets layer.
//
// /keystatic, /api/keystatic/*: Keystatic admin (GitHub mode), rendered by Astro.
// POST /api/inquiry: validate -> verify Turnstile -> verify the optional Google ID
// token (its email replaces the typed one) -> insert into D1 -> store files in
// R2 -> optional email. JSON (text only) or multipart with up to 5 "files" fields.
// Bindings / env (wrangler.jsonc + Worker secrets; locally .dev.vars):
//   ASSETS                static assets (./dist)
//   DB                    D1 database "inquiries"
//   UPLOADS               R2 bucket for attachments (private); optional: without it
//                         only images and PDFs survive, as email attachments
//   MEDIA                 R2 bucket "oxy-media" (private), served at /media/*
//   INQUIRY_RATE_LIMIT    Workers Rate Limiting binding, approximate first line
//   InquiryLimiter        Durable Object (ctx.exports), exact count: 5 POSTs /
//                         60 s per IPv4 address or IPv6 /64 (worker/rate-limit.ts)
//   TURNSTILE_SECRET_KEY  required (test key in .dev.vars.example)
//   FILE_LINK_SECRET      HMAC key for /api/files download links (AI, EPS, SVG,
//                         ZIP, XLSX, DOCX are linked, not attached); optional:
//                         without it the email names those files but has no link
//   RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM   optional; email is skipped when unset
// Every response gets security headers (worker/headers.ts).
// scheduled (cron, wrangler.jsonc): deletes inquiries + files older than 365 days
// (worker/retention.ts).

import { handle } from '@astrojs/cloudflare/handler';
import { UPLOAD, ATTACH_EXTS, allowedName, extOf } from '../src/lib/uploads';
import { SITE } from '../src/lib/site';
import { verifyGoogleToken } from './google';
import { MIME, LINK_TTL, magicOk, safeName, serveFile, signedFileUrl } from './files';
import { withSecurityHeaders } from './headers';
import { serveMedia } from './media';
import { purgeExpired } from './retention';
import { allowInquiry, type InquiryLimiter } from './rate-limit';

export { InquiryLimiter } from './rate-limit';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  UPLOADS?: R2Bucket;
  MEDIA?: R2Bucket;
  INQUIRY_RATE_LIMIT?: RateLimit;
  FILE_LINK_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  NOTIFY_TO?: string;
  NOTIFY_FROM?: string;
}

const TYPES = ['product', 'brand', 'oem-odm', 'press', 'other'] as const;
// No whitespace, control chars or , ; < > " anywhere: reply_to must stay one address.
const EMAIL_RE = /^[^\s@,;<>"\u0000-\u001f\u007f]+@[^\s@,;<>"\u0000-\u001f\u007f]+\.[^\s@,;<>"\u0000-\u001f\u007f]+$/;
// Line breaks and other control chars would end up in the mail subject.
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const LIMITS = { name: 120, email: 200, company: 200, message: 5000, page: 300 } as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type Input = { name: string; email: string; company: string; inquiry_type: string; message: string; lang: 'zh' | 'en'; page: string; token: string; google: string };

function validate(raw: Record<string, unknown>): { data?: Input; errors?: Record<string, string> } {
  const s = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : '');
  const data: Input = {
    name: s('name'),
    email: s('email'),
    google: s('google_credential'),
    company: s('company'),
    inquiry_type: s('inquiry_type') || 'other',
    message: s('message'),
    lang: s('lang') === 'en' ? 'en' : 'zh',
    page: s('page').slice(0, LIMITS.page),
    token: s('cf-turnstile-response'),
  };
  const errors: Record<string, string> = {};
  if (!data.name) errors.name = 'required';
  // With a Google credential the typed address is ignored (see handleInquiry).
  if (!data.google) {
    if (!data.email) errors.email = 'required';
    else if (!EMAIL_RE.test(data.email)) errors.email = 'invalid';
  }
  if (!data.message) errors.message = 'required';
  for (const k of ['name', 'company'] as const) if (CONTROL_RE.test(data[k])) errors[k] = 'invalid';
  if (!(TYPES as readonly string[]).includes(data.inquiry_type)) errors.inquiry_type = 'invalid';
  for (const k of ['name', 'email', 'company', 'message'] as const) if (!(k === 'email' && data.google)) if (data[k].length > LIMITS[k]) errors[k] = 'too_long';
  return Object.keys(errors).length ? { errors } : { data };
}

type Upload = { filename: string; ext: string; size: number; bytes: ArrayBuffer };

// Sizes and count first, then the extension of the cleaned name, then the
// file's own magic bytes (the browser's MIME type is not trusted).
async function readFiles(files: File[]): Promise<{ uploads?: Upload[]; error?: string }> {
  if (files.length > UPLOAD.maxFiles) return { error: 'too_many' };
  if (files.some((f) => f.size > UPLOAD.maxFileBytes)) return { error: 'too_large' };
  if (files.reduce((n, f) => n + f.size, 0) > UPLOAD.maxTotalBytes) return { error: 'total_too_large' };
  const uploads: Upload[] = [];
  for (const f of files) {
    const filename = safeName(f.name);
    const ext = extOf(filename);
    if (!allowedName(filename)) return { error: 'type' };
    const bytes = await f.arrayBuffer();
    if (!magicOk(ext, bytes)) return { error: 'type' };
    uploads.push({ filename, ext, size: f.size, bytes });
  }
  return { uploads };
}

type Stored = Upload & { type: string; key: string | null };

async function storeFiles(env: Env, id: number, files: Upload[]): Promise<Stored[]> {
  const out: Stored[] = [];
  for (const [i, { filename, ext, size, bytes }] of files.entries()) {
    const type = MIME[ext];
    const key = env.UPLOADS ? `inquiries/${id}/${i + 1}-${filename}` : null;
    if (key) await env.UPLOADS!.put(key, bytes, { httpMetadata: { contentType: type } });
    out.push({ filename, ext, type, size, key, bytes });
  }
  if (out.length)
    await env.DB.batch(out.map((a) =>
      env.DB.prepare('INSERT INTO inquiry_files (inquiry_id, r2_key, filename, content_type, size) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(id, a.key, a.filename, a.type, a.size)));
  return out;
}

// Base64 in 3-byte-aligned chunks: no single huge binary string.
function base64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf);
  const parts: string[] = [];
  for (let i = 0; i < u.length; i += 0xc000) parts.push(btoa(String.fromCharCode(...u.subarray(i, i + 0xc000))));
  return parts.join('');
}

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

async function verifyTurnstile(secret: string, token: string, ip: string | null) {
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const out = (await res.json()) as { success: boolean; 'error-codes'?: string[] };
  return out;
}

async function notify(env: Env, origin: string, id: number, d: Input, files: Stored[]) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_TO) return false;
  // Images and PDFs ride along as attachments; everything else stays in R2 and
  // gets a signed download link (valid LINK_TTL).
  const attach = files.filter((f) => ATTACH_EXTS.includes(f.ext));
  const linked = files.filter((f) => !ATTACH_EXTS.includes(f.ext));
  const links = await Promise.all(linked.map(async (f) =>
    `- ${f.filename} (${kb(f.size)}): ${f.key && env.FILE_LINK_SECRET ? await signedFileUrl(origin, f.key, env.FILE_LINK_SECRET) : f.key ? `no link (FILE_LINK_SECRET unset), R2 key ${f.key}` : 'not stored (no R2 bucket)'}`));
  const text = [
    `#${id} ${d.inquiry_type} (${d.lang})`,
    `Name: ${d.name}`,
    `Email: ${d.email}${d.google ? ' (Google sign-in)' : ''}`,
    `Company: ${d.company || '-'}`,
    `Page: ${d.page || '-'}`,
    ...(files.length ? [`Files: ${files.map((f) => `${f.filename} (${kb(f.size)})`).join(', ')}`] : []),
    ...(links.length ? ['', `Download links (valid ${LINK_TTL / 86400} days):`, ...links] : []),
    '',
    d.message,
  ].join('\n');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.NOTIFY_FROM || 'Oxy website <onboarding@resend.dev>',
      to: env.NOTIFY_TO.split(',').map((x) => x.trim()),
      reply_to: d.email,
      subject: `[Oxy inquiry] ${d.inquiry_type} · ${d.name}${d.company ? ` · ${d.company}` : ''}`,
      text,
      ...(attach.length && { attachments: attach.map((f) => ({ filename: f.filename, content: base64(f.bytes) })) }),
    }),
  });
  if (!res.ok) console.error('resend failed', res.status, await res.text());
  return res.ok;
}

async function handleInquiry(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const ip = request.headers.get('cf-connecting-ip');
  const objects = (ctx.exports as unknown as { InquiryLimiter: DurableObjectNamespace<InquiryLimiter> }).InquiryLimiter;
  if (!(await allowInquiry(env.INQUIRY_RATE_LIMIT, objects, ip, env.TURNSTILE_SECRET_KEY || ''))) {
    const res = json({ ok: false, error: 'rate_limited' }, 429);
    res.headers.set('retry-after', '60');
    return res;
  }
  // Size gate before anything is buffered: a multipart body needs a declared
  // length (browsers always send one); the cap is the total upload limit plus
  // 1 MB for the form fields and multipart framing.
  const type = request.headers.get('content-type') || '';
  const isJson = type.includes('application/json');
  const length = Number(request.headers.get('content-length'));
  if ((!isJson && !request.headers.get('content-length')) || length > UPLOAD.maxTotalBytes + 1024 * 1024)
    return json({ ok: false, error: 'payload_too_large' }, 413);
  let raw: Record<string, unknown>;
  let files: File[] = [];
  try {
    if (isJson) {
      const body: unknown = await request.json();
      if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ ok: false, error: 'bad_request' }, 400);
      raw = body as Record<string, unknown>;
    } else {
      const form = await request.formData();
      files = form.getAll('files').filter((f): f is File => typeof f !== 'string' && f.size > 0);
      form.delete('files');
      raw = Object.fromEntries(form);
    }
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  // Checks only (nothing stored or sent) until Turnstile has passed below.
  const { data, errors } = validate(raw);
  const { uploads, error: fileError } = await readFiles(files);
  if (!data || !uploads) return json({ ok: false, error: 'validation', errors: { ...errors, ...(fileError && { files: fileError }) } }, 422);

  if (!env.TURNSTILE_SECRET_KEY) return json({ ok: false, error: 'server_misconfigured' }, 500);
  if (!data.token) return json({ ok: false, error: 'turnstile_missing' }, 400);
  const ts = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, data.token, ip);
  if (!ts.success) return json({ ok: false, error: 'turnstile_failed', codes: ts['error-codes'] }, 403);

  // Never trust the client's address when it claims a Google sign-in.
  if (data.google) {
    let email: string | null;
    try {
      email = await verifyGoogleToken(data.google, SITE.googleClientId);
    } catch (e) {
      console.error('google verify unavailable', (e as Error).message);
      return json({ ok: false, error: 'google_unavailable' }, 503);
    }
    if (!email || !EMAIL_RE.test(email) || email.length > LIMITS.email) return json({ ok: false, error: 'google_invalid' }, 401);
    data.email = email;
  }

  const row = await env.DB.prepare(
    `INSERT INTO inquiries (name, email, company, inquiry_type, message, lang, page, ip, user_agent)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING id`,
  )
    .bind(data.name, data.email, data.company || null, data.inquiry_type, data.message, data.lang, data.page || null, ip, request.headers.get('user-agent'))
    .first<{ id: number }>();
  const id = row!.id;
  const stored = await storeFiles(env, id, uploads);

  ctx.waitUntil(
    notify(env, new URL(request.url).origin, id, data, stored)
      .then(async (sent) => { if (sent) await env.DB.prepare('UPDATE inquiries SET notified = 1 WHERE id = ?1').bind(id).run(); })
      .catch((e) => console.error('notify error', e)),
  );

  return json({ ok: true, id });
}

export default {
  async fetch(request, env, ctx) {
    return withSecurityHeaders(await route(request, env, ctx), new URL(request.url).pathname);
  },
  async scheduled(controller, env) {
    const r = await purgeExpired(env.DB, env.UPLOADS, new Date(controller.scheduledTime));
    console.log(JSON.stringify({ job: 'retention', ...r }));
  },
} satisfies ExportedHandler<Env>;

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  // One canonical host: www -> apex (301), so OAuth callbacks and canonical URLs match.
  if (url.hostname === 'www.oxydesigns.com') {
    url.protocol = 'https:';
    url.hostname = 'oxydesigns.com';
    return Response.redirect(url.toString(), 301);
  }
  const { pathname } = url;
  if (pathname === '/api/inquiry' || pathname === '/api/inquiry/') {
    if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
    return handleInquiry(request, env, ctx);
  }
  if (pathname.startsWith('/api/files/')) return serveFile(request, url, env.UPLOADS, env.FILE_LINK_SECRET);
  if (pathname.startsWith('/media/')) return serveMedia(request, pathname, env.MEDIA);
  // Keystatic admin + API (on-demand Astro routes, GitHub mode only).
  // Keystatic admin + API (Astro on-demand routes). Only in GitHub mode: local
  // mode needs a filesystem, so without the GitHub App the admin is a 404.
  if (pathname.startsWith('/api/keystatic') || pathname === '/keystatic' || pathname.startsWith('/keystatic/')) {
    if (!import.meta.env.PUBLIC_KEYSTATIC_GITHUB_APP_SLUG) return env.ASSETS.fetch(request); // no such asset -> 404 page
    return handle(request, env, ctx);
  }
  if (pathname.startsWith('/api/')) return json({ ok: false, error: 'not_found' }, 404);
  return env.ASSETS.fetch(request);
}
