import { describe, expect, it } from 'vitest';
import { fallbackPlan, tonightPlan } from '../shared/director.js';
import { makeRng } from '../shared/rng.js';
import type { NightPlan, TrainSpec } from '../shared/schema.js';
import { Bot, type BotStyle } from '../src/sim/bot.js';
import * as T from '../src/sim/tuning.js';
import { World } from '../src/sim/world.js';

function play(plan: NightPlan, seed: number, style: BotStyle, watch?: (w: World) => void) {
  const w = new World(plan, seed);
  const bot = new Bot(w, style, makeRng(seed ^ 0x9e37));
  let seconds = 0;
  while (!w.ended && seconds < 240) {
    bot.update(T.DT);
    w.step(T.DT);
    watch?.(w);
    for (const e of w.events) if (e.type === 'needAdapt') w.setFinalAct(fallbackPlan({ mode: 'adapt', stats: w.stats }));
    w.events.length = 0;
    seconds += T.DT;
  }
  return { w, seconds };
}
const seeds = Array.from({ length: 24 }, (_, i) => 1000 + i * 77);
const avg = (n: number[]) => n.reduce((a, b) => a + b, 0) / n.length;

describe('a generated night', () => {
  it('always offers a way to stay out of the feed', () => {
    const falls = seeds.map((s) => play(tonightPlan(s), s, { sleeps: true, upper: 0 }).w.stats.reelFalls);
    expect(falls).toEqual(seeds.map(() => 0));
  });

  it('is playable whichever track you prefer', () => {
    const falls = seeds.map((s) => play(tonightPlan(s), s, { sleeps: true, upper: 0.6 }).w.stats.reelFalls);
    expect(avg(falls)).toBeLessThan(0.5);
  });

  it('is playable for the worst plans a model could legally send', () => {
    const extremes: TrainSpec['kind'][] = ['quick', 'local', 'long'];
    for (const kind of extremes) {
      const trains = Array.from({ length: 6 }, (_, i): TrainSpec => ({ label: `T${i}`, kind, urgency: 3, stake: 5 }));
      for (const s of seeds.slice(0, 8)) {
        const { w } = play({ trains, reel_titles: ['a b', 'c d'], line: 'x', because: 'y' }, s, { sleeps: false, upper: 0 });
        expect(w.stats.reelFalls).toBe(0);
        expect(w.stats.shipped.length).toBeGreaterThan(8);
      }
    }
  });

  it('keeps every same-track gap inside launch range, and pings apart', () => {
    for (const s of seeds) {
      play(tonightPlan(s), s, { sleeps: true, upper: 0.4 }, (w) => {
        const near = w.trains.filter((t) => t.track === 1 && t.cars[0]!.x > 0);
        for (let i = 1; i < near.length; i++) {
          const end = near[i - 1]!.cars.at(-1)!;
          const gap = near[i]!.cars[0]!.x - (end.x + end.w);
          const range = w.runSpeed * ((2 * T.LAUNCH_V) / T.LAUNCH_G) - (T.ENGINE_W - 62);
          expect(gap).toBeGreaterThan(100);
          expect(gap).toBeLessThan(range + 60);
        }
        for (const t of near) {
          const at = t.cars.flatMap((c) => c.hazards.map((h) => c.x + h.at));
          for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThan(300);
        }
      });
    }
  }, 30_000);

  it('runs about ninety seconds and visits all three places', () => {
    const runs = seeds.map((s) => play(tonightPlan(s), s, { sleeps: true, upper: 0.4 }));
    const awake = seeds.map((s) => play(tonightPlan(s), s, { sleeps: false, upper: 0.4 }));
    console.log('seconds: sleeps', avg(runs.map((r) => r.seconds)).toFixed(1), 'never', avg(awake.map((r) => r.seconds)).toFixed(1));
    for (const r of [...runs, ...awake]) { expect(r.w.act).toBe(2); expect(r.seconds).toBeGreaterThan(50); expect(r.seconds).toBeLessThan(150); }
  });

  it('makes never sleeping lose', () => {
    const rested = seeds.map((s) => play(tonightPlan(s), s, { sleeps: true, upper: 0.4 }).w);
    const awake = seeds.map((s) => play(tonightPlan(s), s, { sleeps: false, upper: 0.4 }).w);
    console.log('final: sleeps', avg(rested.map((w) => w.finalScore)), 'raw', avg(rested.map((w) => w.score)), 'shipped', avg(rested.map((w) => w.stats.shipped.length)),
      '| never', avg(awake.map((w) => w.finalScore)), 'raw', avg(awake.map((w) => w.score)), 'shipped', avg(awake.map((w) => w.stats.shipped.length)));
    expect(avg(rested.map((w) => w.finalScore))).toBeGreaterThan(1.5 * avg(awake.map((w) => w.finalScore)));
    rested.forEach((w, i) => expect(w.finalScore).toBeGreaterThan(awake[i]!.finalScore));
  });

  it('wakes you beside the train you chose', () => {
    const w = new World(tonightPlan(5), 5);
    const bot = new Bot(w, { sleeps: true, upper: 0 }, makeRng(1));
    let chosen = '';
    for (let i = 0; i < 120 * 90 && !w.ended; i++) {
      bot.update(T.DT);
      w.step(T.DT);
      for (const e of w.events) {
        if (e.type === 'sleep') chosen = e.chosen;
        if (e.type === 'wake') { expect(w.on?.spec.label).toBe(chosen); expect(w.on?.pinned).toBe(true); expect(w.fatigue).toBe(0); }
      }
      w.events.length = 0;
    }
    expect(chosen).not.toBe('');
  });

  it('is the same night for everyone on the same seed', () => {
    const run = () => play(tonightPlan(42), 42, { sleeps: true, upper: 0.4 }).w.stats;
    expect(run()).toEqual(run());
  });
});
