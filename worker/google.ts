// Server-side check of a Google Identity Services ID token (inquiry form).
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
// Never log or store the token.

export const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
const MAX_TOKEN = 4096;
const SKEW = 60; // seconds of clock difference tolerated on exp
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

type Jwk = JsonWebKey & { kid?: string };
let cache: { keys: Jwk[]; fetched: number; expires: number } | null = null;

// Google rotates keys: cached for the response's max-age; an unknown kid
// refetches, at most once a minute.
async function findKey(kid: string, fetcher: (url: string) => Promise<Response>, now: number) {
  let key = cache && now < cache.expires ? cache.keys.find((k) => k.kid === kid) : undefined;
  if (!key && (!cache || now >= cache.expires || now - cache.fetched > 60_000)) {
    const res = await fetcher(JWKS_URL);
    if (!res.ok) throw new Error(`google keys: HTTP ${res.status}`);
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] ?? 300);
    const { keys } = (await res.json()) as { keys: Jwk[] };
    cache = { keys, fetched: now, expires: now + maxAge * 1000 };
    key = keys.find((k) => k.kid === kid);
  }
  return key;
}

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (s: string) => JSON.parse(new TextDecoder().decode(bytes(s))) as Record<string, unknown>;

/** The verified email, or null for a bad token. Throws if Google's keys cannot be fetched. */
export async function verifyGoogleToken(
  token: string,
  clientId: string,
  { fetcher = (url: string) => fetch(url), now = Date.now() }: { fetcher?: (url: string) => Promise<Response>; now?: number } = {},
): Promise<string | null> {
  if (!clientId || token.length > MAX_TOKEN) return null;
  const [head, body, sig, extra] = token.split('.');
  if (!sig || extra !== undefined) return null;
  let header: Record<string, unknown>, claims: Record<string, unknown>, signature: Uint8Array<ArrayBuffer>;
  try {
    header = part(head);
    claims = part(body);
    signature = bytes(sig);
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !claims) return null;
  } catch {
    return null;
  }
  const jwk = await findKey(header.kid, fetcher, now);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, RSA, false, ['verify']);
  if (!(await crypto.subtle.verify(RSA, key, signature, new TextEncoder().encode(`${head}.${body}`)))) return null;
  const { iss, aud, exp, email, email_verified } = claims;
  if (!ISSUERS.includes(iss as string) || aud !== clientId) return null;
  if (typeof exp !== 'number' || exp + SKEW <= now / 1000) return null;
  return email_verified === true && typeof email === 'string' ? email : null;
}
