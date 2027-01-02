/// <reference types="@cloudflare/workers-types" />
// Test Worker for scripts/rate-limit-test.mjs.
import { allowInquiry, InquiryLimiter as Limiter } from '../worker/rate-limit';

export class InquiryLimiter extends Limiter {
  stored() {
    return [...this.ctx.storage.kv.list()].length;
  }
}

export default {
  async fetch(request: Request, env: { INQUIRY_RATE_LIMIT: RateLimit }, ctx: any) {
    const url = new URL(request.url);
    const q = (k: string) => url.searchParams.get(k)!;
    const objects = ctx.exports.InquiryLimiter;
    if (url.pathname === '/take') return Response.json(await objects.getByName(q('name')).take(Number(q('limit')), Number(q('window'))));
    if (url.pathname === '/stored') return Response.json(await objects.getByName(q('name')).stored());
    const binding = q('binding') === 'refuse' ? { limit: async () => ({ success: false }) } : env.INQUIRY_RATE_LIMIT;
    const broken = { getByName: () => ({ take: async () => { throw new Error('object unavailable'); } }) };
    return Response.json(await allowInquiry(binding, q('object') === 'broken' ? (broken as any) : objects, q('ip'), 'test-secret'));
  },
};
