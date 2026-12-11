/// <reference types="@cloudflare/workers-types" />
// Worker entry (Cloudflare Workers + static assets, see wrangler.jsonc), built by
// the Astro Cloudflare adapter. Runs first on every request (www -> apex 301),
// then hands everything except /api/* and /keystatic to the assets layer.
//
// /keystatic, /api/keystatic/*: Keystatic admin (GitHub mode), rendered by Astro.
// POST /api/inquiry: validate -> verify Turnstile -> insert into D1 -> optional email.
// Bindings / env (wrangler.jsonc + Worker secrets; locally .dev.vars):
//   ASSETS                static assets (./dist)
//   DB                    D1 database "inquiries"
//   TURNSTILE_SECRET_KEY  required (test key in .dev.vars.example)
//   RESEND_API_KEY, NOTIFY_TO, NOTIFY_FROM   optional; email is skipped when unset

import { handle } from '@astrojs/cloudflare/handler';

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
  NOTIFY_TO?: string;
  NOTIFY_FROM?: string;
}

const TYPES = ['product', 'brand', 'oem-odm', 'press', 'other'] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 120, email: 200, company: 200, message: 5000, page: 300 } as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type Input = { name: string; email: string; company: string; inquiry_type: string; message: string; lang: 'zh' | 'en'; page: string; token: string };

function validate(raw: Record<string, unknown>): { data?: Input; errors?: Record<string, string> } {
  const s = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : '');
  const data: Input = {
    name: s('name'),
    email: s('email'),
    company: s('company'),
    inquiry_type: s('inquiry_type') || 'other',
    message: s('message'),
    lang: s('lang') === 'en' ? 'en' : 'zh',
    page: s('page').slice(0, LIMITS.page),
    token: s('cf-turnstile-response'),
  };
  const errors: Record<string, string> = {};
  if (!data.name) errors.name = 'required';
  if (!data.email) errors.email = 'required';
  else if (!EMAIL_RE.test(data.email)) errors.email = 'invalid';
  if (!data.message) errors.message = 'required';
  if (!(TYPES as readonly string[]).includes(data.inquiry_type)) errors.inquiry_type = 'invalid';
  for (const k of ['name', 'email', 'company', 'message'] as const) if (data[k].length > LIMITS[k]) errors[k] = 'too_long';
  return Object.keys(errors).length ? { errors } : { data };
}

async function verifyTurnstile(secret: string, token: string, ip: string | null) {
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const out = (await res.json()) as { success: boolean; 'error-codes'?: string[] };
  return out;
}

async function notify(env: Env, id: number, d: Input) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_TO) return false;
  const text = [
    `#${id} ${d.inquiry_type} (${d.lang})`,
    `Name: ${d.name}`,
    `Email: ${d.email}`,
    `Company: ${d.company || '-'}`,
    `Page: ${d.page || '-'}`,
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
    }),
  });
  if (!res.ok) console.error('resend failed', res.status, await res.text());
  return res.ok;
}

async function handleInquiry(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let raw: Record<string, unknown>;
  try {
    const type = request.headers.get('content-type') || '';
    raw = type.includes('application/json') ? await request.json() : Object.fromEntries(await request.formData());
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  const { data, errors } = validate(raw);
  if (!data) return json({ ok: false, error: 'validation', errors }, 422);

  if (!env.TURNSTILE_SECRET_KEY) return json({ ok: false, error: 'server_misconfigured' }, 500);
  if (!data.token) return json({ ok: false, error: 'turnstile_missing' }, 400);
  const ip = request.headers.get('cf-connecting-ip');
  const ts = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, data.token, ip);
  if (!ts.success) return json({ ok: false, error: 'turnstile_failed', codes: ts['error-codes'] }, 403);

  const row = await env.DB.prepare(
    `INSERT INTO inquiries (name, email, company, inquiry_type, message, lang, page, ip, user_agent)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) RETURNING id`,
  )
    .bind(data.name, data.email, data.company || null, data.inquiry_type, data.message, data.lang, data.page || null, ip, request.headers.get('user-agent'))
    .first<{ id: number }>();
  const id = row!.id;

  ctx.waitUntil(
    notify(env, id, data)
      .then(async (sent) => { if (sent) await env.DB.prepare('UPDATE inquiries SET notified = 1 WHERE id = ?1').bind(id).run(); })
      .catch((e) => console.error('notify error', e)),
  );

  return json({ ok: true, id });
}

export default {
  async fetch(request, env, ctx) {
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
    // Keystatic admin + API (on-demand Astro routes, GitHub mode only).
    // Keystatic admin + API (Astro on-demand routes). Only in GitHub mode: local
    // mode needs a filesystem, so without the GitHub App the admin is a 404.
    if (pathname.startsWith('/api/keystatic') || pathname === '/keystatic' || pathname.startsWith('/keystatic/')) {
      if (!import.meta.env.PUBLIC_KEYSTATIC_GITHUB_APP_SLUG) return env.ASSETS.fetch(request); // no such asset -> 404 page
      return handle(request, env, ctx);
    }
    if (pathname.startsWith('/api/')) return json({ ok: false, error: 'not_found' }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
