import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST, resetLimits } from '../api/dispatch.js';
import { fallbackPlan, parsePlate } from '../shared/director.js';
import { LIMITS, validatePlan, type NightStats } from '../shared/schema.js';

const stats: NightStats = {
  shipped: ['HACKATHON'], abandoned: ['COMMON APP'], letGo: 9, trips: 1, reelSeconds: 2, reelFalls: 1, sleptMinutes: 75, chosen: ['FAFSA'], score: 900,
  byKind: { quick: { shipped: 1, abandoned: 0, passed: 1 }, local: { shipped: 0, abandoned: 0, passed: 2 }, long: { shipped: 0, abandoned: 1, passed: 1 } },
};
const good = {
  trains: Array.from({ length: 6 }, (_, i) => ({ label: `Task ${i}`, kind: 'local', urgency: 2, stake: 3 })),
  reel_titles: ['one more video', 'just this one'], line: 'Six things, one night.', because: 'you listed six',
};
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://game.test/api/dispatch', { method: 'POST', body: JSON.stringify(body), headers }));
const gemini = (text: string, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status }));

beforeEach(() => { resetLimits(); vi.stubEnv('GEMINI_API_KEY', 'test-key'); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('api/dispatch', () => {
  it('returns the Gemini plan when it is valid, and keeps the key out of the URL and reply', async () => {
    const f = gemini(JSON.stringify(good));
    vi.stubGlobal('fetch', f);
    const res = await post({ mode: 'build', plate: 'six tasks' });
    const text = await res.text();
    expect(res.headers.get('x-dispatch-source')).toBe('gemini');
    expect(JSON.parse(text).trains[0].label).toBe('TASK 0');
    expect(text).not.toContain('test-key');
    expect(String((f.mock.calls as unknown[][])[0]![0])).toContain('gemini-3.5-flash-lite:generateContent');
    expect(String((f.mock.calls as unknown[][])[0]![0])).not.toContain('test-key');
  });

  it.each([
    ['bad_json', () => gemini('not json')],
    ['failed_validation', () => gemini('{"trains":[]}')],
    ['upstream_429', () => gemini('', 429)],
    ['network', () => vi.fn(async () => { throw new TypeError('down'); })],
    ['timeout', () => vi.fn(async () => { throw new DOMException('slow', 'TimeoutError'); })],
  ])('falls back on %s', async (reason, mock) => {
    vi.stubGlobal('fetch', mock());
    const res = await post({ mode: 'adapt', stats });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-dispatch-reason')).toBe(reason);
    expect(validatePlan(await res.json(), 'adapt')).not.toBeNull();
  });

  it('tells Gemini about the night in words, with no field names to repeat', async () => {
    const f = gemini(JSON.stringify(good));
    vi.stubGlobal('fetch', f);
    await post({ mode: 'adapt', stats });
    const sent = String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body);
    expect(sent).toContain('Sleep: 1h15');
    expect(sent).not.toMatch(/sleptMinutes|letGo|reelFalls|byKind/);
  });

  it('retries when Gemini is busy, but not when it says no', async () => {
    const replies = [503, 503, 200];
    const f = vi.fn(async () => { const status = replies.shift()!; return status === 200 ? gemini(JSON.stringify(good))() : new Response('', { status }); });
    vi.stubGlobal('fetch', f);
    expect((await post({ mode: 'build', plate: 'six tasks' })).headers.get('x-dispatch-source')).toBe('gemini');
    expect(f).toHaveBeenCalledTimes(3);
    const no = gemini('', 429);
    vi.stubGlobal('fetch', no);
    expect((await post({ mode: 'build', plate: 'six tasks' })).headers.get('x-dispatch-reason')).toBe('upstream_429');
    expect(no).toHaveBeenCalledTimes(1);
  });

  it('never shows half a word or half a title, or turns sleep into a train', () => {
    const plan = validatePlan({ ...good, trains: [...good.trains, { label: 'Robotics regional' }, { label: 'Write introduction' }, { label: 'Sleep' }],
      reel_titles: ['one more video', 'just this one', 'ten desks', 'how to build a robot axle out of old forks'] }, 'build')!;
    expect(plan.trains.map((t) => t.label)).toEqual(expect.arrayContaining(['ROBOTICS', 'WRITE']));
    expect(plan.trains.map((t) => t.label)).not.toContain('SLEEP');
    expect(plan.reel_titles).toEqual(['one more video', 'just this one', 'ten desks']);
  });

  it('falls back without a key and never calls out', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const f = gemini('{}');
    vi.stubGlobal('fetch', f);
    expect((await post({ mode: 'note', stats })).headers.get('x-dispatch-reason')).toBe('no_key');
    expect(f).not.toHaveBeenCalled();
    expect(await GET().json()).toEqual({ dispatcher: 'fallback', model: 'gemini-3.5-flash-lite' });
  });

  it('rate limits one client without breaking their game', async () => {
    vi.stubGlobal('fetch', gemini(JSON.stringify(good)));
    let last: Response | undefined;
    for (let i = 0; i < 15; i++) last = await post({ mode: 'build', plate: 'essay' }, { 'x-forwarded-for': '1.2.3.4' });
    expect(last!.status).toBe(200);
    expect(last!.headers.get('x-dispatch-reason')).toBe('rate_limited');
  });

  it('rejects junk, oversized bodies and other sites', async () => {
    expect((await post({ mode: 'chat' })).status).toBe(400);
    expect((await post({ mode: 'build', plate: 'x'.repeat(9000) })).status).toBe(413);
    expect((await post({ mode: 'build', plate: 'essay' }, { origin: 'https://evil.test', host: 'game.test' })).status).toBe(403);
  });
});

describe('fallback director', () => {
  it('reads a plate the way a person would', () => {
    const got = parsePlate("I have to finish my history essay due tomorrow, call mom, and my UIUC application by friday");
    expect(got.map((t) => t.label)).toEqual(['HISTORY ESSAY', 'CALL MOM', 'UIUC APPLICATION']);
    expect(got.map((t) => t.urgency)).toEqual([3, 1, 2]);
  });

  it('answers every request with a plan that passes the same validation as Gemini', () => {
    for (const plate of ['x y', 'laundry', 'a,b,c', 'rent, rent, rent', '期末考试, 作业', '!!! ???', 'essay '.repeat(40)]) {
      const plan = fallbackPlan({ mode: 'build', plate });
      expect(validatePlan(plan, 'build'), plate).toEqual(plan);
    }
    for (const s of [stats, { ...stats, sleptMinutes: 0 }, { ...stats, reelSeconds: 30 }, { ...stats, trips: 9, byKind: { ...stats.byKind, long: { shipped: 0, abandoned: 0, passed: 0 } } }]) {
      expect(validatePlan(fallbackPlan({ mode: 'adapt', stats: s }), 'adapt')).not.toBeNull();
      expect(validatePlan(fallbackPlan({ mode: 'note', stats: s }), 'note')).not.toBeNull();
    }
  });

  it('does not turn a crisis into a game', () => {
    const plan = fallbackPlan({ mode: 'build', plate: 'i want to die' });
    expect(plan.line).toContain('988');
  });
});

describe('validatePlan', () => {
  it('repairs what it can and strips markup', () => {
    const plan = validatePlan({ ...good, trains: [{ label: '<b>essay</b> — final version of it', kind: 'rocket', urgency: 99, stake: -4 }, ...good.trains] }, 'build')!;
    expect(plan.trains[0]).toMatchObject({ kind: 'local', urgency: 3, stake: 1 });
    expect(plan.trains[0]!.label).not.toMatch(/[<>—]/);
    expect(plan.trains[0]!.label.length).toBeLessThanOrEqual(LIMITS.label);
  });
});
