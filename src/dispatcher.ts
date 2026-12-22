import { fallbackPlan } from '../shared/director.js';
import { validatePlan, type DispatchRequest, type NightPlan } from '../shared/schema.js';

/** Static hosts have no server to ask, so don't knock. */
const NO_SERVER = import.meta.env.VITE_DISPATCH === 'off';

export interface Dispatch { plan: NightPlan; live: boolean; reason: string }

/** Always resolves, always playable. The server falls back by itself; this covers the server being unreachable. */
export async function dispatch(req: DispatchRequest): Promise<Dispatch> {
  const started = performance.now();
  let out: Dispatch;
  try {
    if (NO_SERVER) throw new Error('static_host');
    const res = await fetch('/api/dispatch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      signal: AbortSignal.timeout(10000),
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

export async function dispatcherIsLive(): Promise<boolean> {
  if (NO_SERVER) return false;
  try {
    const res = await fetch('/api/dispatch', { signal: AbortSignal.timeout(4000) });
    return res.ok && ((await res.json()) as { dispatcher?: string }).dispatcher === 'gemini';
  } catch { return false; }
}
