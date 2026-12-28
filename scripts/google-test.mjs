// Unit test for worker/google.ts with locally generated RSA keys (no network).
// Run: npm run test:google
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyGoogleToken, JWKS_URL } from '../worker/google.ts';

const CLIENT_ID = 'test-client.apps.googleusercontent.com';
const NOW = Date.parse('2026-12-27T00:00:00Z');
const sec = NOW / 1000;
const RS = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const b64 = (v) => Buffer.from(typeof v === 'string' || v instanceof ArrayBuffer ? v : JSON.stringify(v)).toString('base64url');

const google = await crypto.subtle.generateKey(RS, true, ['sign', 'verify']);
const attacker = await crypto.subtle.generateKey(RS, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', google.publicKey)), kid: 'k1' };

let fetches = 0;
const fetcher = async (url) => {
  assert.equal(url, JWKS_URL);
  fetches++;
  return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'public, max-age=3600' } });
};

const claims = { iss: 'https://accounts.google.com', aud: CLIENT_ID, exp: sec + 3600, email: 'guest@gmail.com', email_verified: true };

async function token(payload = {}, { header = {}, key = google.privateKey } = {}) {
  const head = `${b64({ alg: 'RS256', kid: 'k1', ...header })}.${b64({ ...claims, ...payload })}`;
  return `${head}.${b64(await crypto.subtle.sign(RS.name, key, new TextEncoder().encode(head)))}`;
}
const verify = (t, o = {}) => verifyGoogleToken(t, o.clientId ?? CLIENT_ID, { fetcher, now: o.now ?? NOW });

test('valid token returns the token email, keys are cached', async () => {
  assert.equal(await verify(await token()), 'guest@gmail.com');
  assert.equal(await verify(await token({ iss: 'accounts.google.com' })), 'guest@gmail.com');
  assert.equal(fetches, 1);
});

for (const [name, payload] of [
  ['wrong aud', { aud: 'someone-else' }],
  ['wrong iss', { iss: 'https://evil.example' }],
  ['expired', { exp: sec - 120 }],
  ['no exp', { exp: undefined }],
  ['email not verified', { email_verified: false }],
  ['email_verified as string', { email_verified: 'true' }],
  ['no email', { email: undefined }],
])
  test(`rejects ${name}`, async () => assert.equal(await verify(await token(payload)), null));

test('rejects a signature from another key', async () => {
  assert.equal(await verify(await token({}, { key: attacker.privateKey })), null);
});

test('rejects a tampered payload', async () => {
  const [h, , s] = (await token()).split('.');
  assert.equal(await verify(`${h}.${b64({ ...claims, email: 'other@gmail.com' })}.${s}`), null);
});

test('rejects other algorithms, unknown kid, junk and oversized input', async () => {
  assert.equal(await verify(await token({}, { header: { alg: 'none' } })), null);
  assert.equal(await verify(await token({}, { header: { alg: 'HS256' } })), null);
  assert.equal(await verify(await token({}, { header: { kid: 'k2' } })), null);
  for (const junk of ['', 'a.b', 'a.b.c', '!!.??.**', `${b64('null')}.${b64('null')}.x`, 'x'.repeat(10_000)])
    assert.equal(await verify(junk), null);
});

test('rejects everything when no client ID is configured', async () => {
  assert.equal(await verify(await token({ aud: '' }), { clientId: '' }), null);
});

test('a failing key fetch throws (not reported as a bad token)', async () => {
  const later = NOW + 2 * 3600_000; // cache expired
  await assert.rejects(verifyGoogleToken(await token({ exp: later / 1000 + 60 }), CLIENT_ID, { now: later, fetcher: async () => new Response('', { status: 500 }) }));
});
