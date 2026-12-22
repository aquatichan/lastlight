import { fallbackPlan } from '../shared/director.js';
import { validatePlan, type DispatchRequest, type NightPlan } from '../shared/schema.js';

/** Static hosts have no server to ask, so don't knock. */
const NO_SERVER = import.meta.env.VITE_DISPATCH === 'off';

export interface Dispatch { plan: NightPlan; live: boolean; reason: string }

/** Demo mode puts Gemini's recorded answers here, so a recording comes out the same every take. */
export const recorded: { model: string } & Partial<Record<DispatchRequest['mode'], NightPlan>> = { model: '' };

/** Always resolves, always playable. The server falls back by itself; this covers the server being unreachable. */
export async function dispatch(req: DispatchRequest): Promise<Dispatch> {
  const tape = recorded[req.mode];
  if (tape) { await new Promise((r) => setTimeout(r, 450)); return { plan: tape, live: true, reason: recorded.model }; }
  const started = performance.now();
  let out: Dispatch;
  try {
    if (NO_SERVER) throw new Error('static_host');
    const res = await fetch('/api/dispatch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(11000),
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const plan = validatePlan(await res.json(), req.mode);
    if (!plan) throw new Error('unreadable');
    const live = res.headers.get('x-dispatch-source') === 'gemini';
    out = { plan, live, reason: live ? res.headers.get('x-dispatch-model') ?? 'gemini' : res.headers.get('x-dispatch-reason') ?? 'fallback' };
  } catch (err) {
    out = { plan: fallbackPlan(req), live: false, reason: err instanceof Error ? err.message : 'offline' };
  }
  console.info(`[dispatcher] ${req.mode}: ${out.live ? 'GEMINI' : 'fallback'} (${out.reason}) in ${Math.round(performance.now() - started)}ms`);
  return out;
}

/** No point asking again when the answer can't change. */
const FINAL = /^(static_host|no_key|http_4|upstream_40)/;

/** Keeps asking until Gemini answers or the time is up. Each try is a playable plan either way. */
export async function dispatchWithin(req: DispatchRequest, ms: number): Promise<Dispatch> {
  const end = performance.now() + ms;
  for (;;) {
    const d = await dispatch(req);
    const wait = /429|rate_limited/.test(d.reason) ? 4000 : 350;
    if (d.live || FINAL.test(d.reason) || performance.now() + wait > end) return d;
    await new Promise((r) => setTimeout(r, wait));
  }
}

export async function dispatcherIsLive(): Promise<boolean> {
  if (NO_SERVER) return false;
  try {
    const res = await fetch('/api/dispatch', { signal: AbortSignal.timeout(4000) });
    return res.ok && ((await res.json()) as { dispatcher?: string }).dispatcher === 'gemini';
  } catch { return false; }
}
