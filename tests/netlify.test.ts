import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetLimits } from '../api/dispatch.js';
import { validatePlan } from '../shared/schema.js';
import handler from '../netlify/functions/dispatch.js';

const url = 'https://redeye.test/.netlify/functions/dispatch';
const post = (headers: Record<string, string> = {}, ip = '9.9.9.9') =>
  handler(new Request(url, { method: 'POST', body: JSON.stringify({ mode: 'build', plate: 'essay tomorrow, call mom' }), headers }), { ip });

beforeEach(() => { resetLimits(); vi.stubEnv('GEMINI_API_KEY', ''); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('answers with the same contract and headers as the Vercel function', async () => {
  const res = await post({ origin: 'https://redeye.test' });
  expect(res.status).toBe(200);
  expect(res.headers.get('x-dispatch-source')).toBe('fallback');
  expect(res.headers.get('x-dispatch-reason')).toBe('no_key');
  expect(validatePlan(await res.json(), 'build')).not.toBeNull();
  expect(await (await handler(new Request(url))).json()).toMatchObject({ dispatcher: 'fallback' });
});

it('refuses other sites and other methods', async () => {
  expect((await post({ origin: 'https://evil.test' })).status).toBe(403);
  expect((await handler(new Request(url, { method: 'DELETE' }))).status).toBe(405);
});

it("can't be talked out of its rate limit with a fake address", async () => {
  vi.stubEnv('GEMINI_API_KEY', 'k');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 500 })));
  const reasons: (string | null)[] = [];
  for (let i = 0; i < 15; i++) reasons.push((await post({ 'x-forwarded-for': `1.1.1.${i}` })).headers.get('x-dispatch-reason'));
  expect(reasons[0]).toBe('upstream_500');
  expect(reasons.at(-1)).toBe('rate_limited');
});
