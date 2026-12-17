// Security headers on every Worker response (pages, assets, API, redirects).
// Two CSPs: the public site (no inline scripts: Astro bundles everything to
// /_astro, fonts are self-hosted) and the Keystatic admin, which renders
// inline island scripts and talks to the GitHub API.

// Turnstile: script + iframe from challenges.cloudflare.com.
// <model-viewer> (case pages with a .glb): Draco / Basis decoders from
// www.gstatic.com (script + wasm, run in blob: workers).
// Cloudflare Web Analytics: beacon.min.js, reporting to cloudflareinsights.com.
const SITE_CSP = [
  "default-src 'self'",
  "script-src 'self' https://challenges.cloudflare.com https://www.gstatic.com https://static.cloudflareinsights.com 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://www.gstatic.com https://cloudflareinsights.com",
  "frame-src https://challenges.cloudflare.com",
  "worker-src 'self' blob:",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const KEYSTATIC_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://avatars.githubusercontent.com https://raw.githubusercontent.com https://*.githubusercontent.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://api.github.com https://raw.githubusercontent.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://github.com",
  "frame-ancestors 'none'",
].join('; ');

export const isKeystatic = (p: string) => p === '/keystatic' || p.startsWith('/keystatic/') || p.startsWith('/api/keystatic');

export function withSecurityHeaders(res: Response, pathname: string): Response {
  const out = new Response(res.body, res); // copy: asset and redirect headers are immutable
  const h = out.headers;
  h.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  h.set('x-content-type-options', 'nosniff');
  h.set('x-frame-options', 'DENY');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  // Keystatic's CSP is Report-Only for now: login + editing could not be checked
  // on previews (no GitHub App secrets there). Enforce it once production shows
  // no violations in the browser console while editing.
  if (isKeystatic(pathname)) h.set('content-security-policy-report-only', KEYSTATIC_CSP);
  else if (!h.has('content-security-policy')) h.set('content-security-policy', SITE_CSP);
  return out;
}
