import { describe, expect, it } from 'vitest';
import { tonightPlan } from '../shared/director.js';
import { hashString, makeRng } from '../shared/rng.js';
import * as T from '../src/sim/tuning.js';
import { World } from '../src/sim/world.js';

/** Someone on their first night: jumps late at edges, holds for a random time, presses DOWN whenever. */
function firstTimer(day: string, k: number): { landed: boolean; slept: boolean } {
  const seed = hashString(day);
  const w = new World(tonightPlan(seed), seed);
  const r = makeRng(k * 7919);
  let hold = 0;
  let aboard = 0;
  let press = 0.5 + r() * 1.6;
  let landed = false;
  while (w.minute < 100 && !w.sleeping) {
    const on = w.on;
    const last = on?.cars.at(-1);
    const edge = last ? last.x + last.w : 999;
    const ping = on?.cars.some((c) => c.hazards.some((h) => !h.hit && c.x + h.at > 20 && c.x + h.at < 130));
    if (hold > 0) hold--;
    else if (w.grounded && (edge < 30 + r() * 70 || ping || w.onReel)) { hold = Math.floor((0.08 + r() * 0.3) / T.DT); w.input.jump = true; }
    if (on?.kind === 'sleeper') { landed = true; aboard += T.DT; if (aboard > press) { w.input.dive = true; press += 0.5; } }
    w.input.held = hold > 0;
    w.step(T.DT);
    w.events.length = 0;
  }
  return { landed, slept: w.sleeping };
}

describe('the first Sleeper', () => {
  // Every date has its own night, and an average over random seeds hid two dates where nobody could board.
  it('can be found and slept in by a clumsy player on every date', () => {
    for (let d = 0; d < 40; d++) {
      const day = new Date(Date.UTC(2026, 11, 20 + d)).toISOString().slice(0, 10);
      const runs = Array.from({ length: 8 }, (_, k) => firstTimer(day, k + 1));
      expect(runs.filter((r) => r.landed).length, `${day} landed`).toBeGreaterThanOrEqual(7);
      expect(runs.filter((r) => r.slept).length, `${day} slept`).toBeGreaterThanOrEqual(7);
    }
  });
});
