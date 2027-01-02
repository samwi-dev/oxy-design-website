// node --test scripts/rate-limit-test.mjs : the POST /api/inquiry limiter
// (worker/rate-limit.ts) in a real local Workers runtime, SQLite Durable Object
// included. The fixture's first-line binding allows 1000/60 s, so it lets
// everything through, as the real one can in production.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { unstable_dev } from 'wrangler';
import { networkOf } from '../worker/rate-limit-key.ts';

let worker;
before(async () => {
  worker = await unstable_dev('scripts/rate-limit-fixture.ts', {
    config: 'scripts/rate-limit-fixture.jsonc',
    persist: false,
    logLevel: 'error',
    experimental: { disableExperimentalWarning: true },
  });
});
after(() => worker?.stop());

const call = async (path, params) => (await worker.fetch(`http://x/${path}?${new URLSearchParams(params)}`)).json();
const allow = (ip, extra = {}) => call('allow', { ip, ...extra });
const times = async (n, ip) => { const out = []; for (let i = 0; i < n; i++) out.push(await allow(ip)); return out; };

test('the 5th passes, the 6th is refused', async () => {
  assert.deepEqual(await times(7, '192.0.2.1'), [true, true, true, true, true, false, false]);
});

test('different IPs are counted apart', async () => {
  await times(5, '192.0.2.2');
  assert.equal(await allow('192.0.2.2'), false);
  assert.equal(await allow('192.0.2.3'), true);
});

test('IPv6 addresses in one /64 share one count', async () => {
  for (let i = 1; i <= 5; i++) assert.equal(await allow(`2001:db8:1:2::${i}`), true);
  assert.equal(await allow('2001:db8:1:2:ffff:ffff:ffff:ffff'), false);
  assert.equal(await allow('2001:db8:1:3::1'), true);
});

test('30 concurrent requests: exactly 5 pass', async () => {
  const out = await Promise.all(Array.from({ length: 30 }, () => allow('192.0.2.4')));
  assert.equal(out.filter(Boolean).length, 5);
});

test('the window expires and the stored times are then deleted', async () => {
  const take = () => call('take', { name: 'w', limit: 2, window: 1500 });
  assert.deepEqual([await take(), await take(), await take()], [true, true, false]);
  assert.equal(await call('stored', { name: 'w' }), 1);
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(await call('stored', { name: 'w' }), 0);
  assert.equal(await take(), true);
});

test('a refusal by the first-line binding stops there', async () => {
  assert.equal(await allow('192.0.2.5', { binding: 'refuse' }), false);
  assert.deepEqual(await times(5, '192.0.2.5'), [true, true, true, true, true]);
});

test('if the Durable Object fails, the form stays usable', async () => {
  assert.equal(await allow('192.0.2.6', { object: 'broken' }), true);
});

test('networkOf', () => {
  for (const [ip, net] of [
    ['203.0.113.9', '203.0.113.9'],
    ['2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd', '2001:db8:1:2::/64'],
    ['2001:db8:1:2::', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::ffff:203.0.113.9', '203.0.113.9'],
    [null, 'unknown'],
  ]) assert.equal(networkOf(ip), net, String(ip));
});
