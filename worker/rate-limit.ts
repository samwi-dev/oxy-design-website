/// <reference types="@cloudflare/workers-types" />
// POST /api/inquiry: at most LIMIT requests per WINDOW_MS for each client
// (networkOf). Two lines:
//   1. the Workers Rate Limiting binding: cheap, but counted per machine and
//      only approximate, so requests on new connections get past it;
//   2. one SQLite Durable Object per client: a single place that counts, exact
//      also for concurrent requests.
// The object is named by an HMAC of the network, so no IP is stored, and it
// deletes its timestamps once they are older than the window.
import { DurableObject } from 'cloudflare:workers';
import { networkOf } from './rate-limit-key';

export const LIMIT = 5;
export const WINDOW_MS = 60_000;

export class InquiryLimiter extends DurableObject {
  // Sliding window: refused requests are not counted. No await between the read
  // and the write, so concurrent calls cannot both take the last place.
  async take(limit: number, windowMs: number): Promise<boolean> {
    const now = Date.now();
    const hits = (this.ctx.storage.kv.get<number[]>('hits') ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= limit) return false;
    this.ctx.storage.kv.put('hits', [...hits, now]);
    await this.ctx.storage.setAlarm(now + windowMs);
    return true;
  }

  // Set by the newest counted request, so everything stored has expired.
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

async function objectName(network: string, secret: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(`rate-limit:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(network));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function allowInquiry(
  binding: RateLimit | undefined,
  objects: DurableObjectNamespace<InquiryLimiter>,
  ip: string | null,
  secret: string,
): Promise<boolean> {
  const network = networkOf(ip);
  if (!binding) console.warn('INQUIRY_RATE_LIMIT binding missing: first-line rate limit skipped');
  else if (!(await binding.limit({ key: network })).success) return false;
  try {
    return await objects.getByName(await objectName(network, secret)).take(LIMIT, WINDOW_MS);
  } catch (e) {
    // Outage or free-plan daily quota used up: keep the form working behind the
    // binding and Turnstile rather than refuse every visitor.
    console.error('rate limit object unavailable', (e as Error).message);
    return true;
  }
}
