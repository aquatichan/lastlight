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
        expect(w.marks.filter((m) => m === 'ship').length).toBeGreaterThan(8);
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

  it('counts trains, not trips: every name lands in one column', () => {
    for (const s of seeds.slice(0, 10)) {
      const whole = new Set<string>();
      const seen = new Set<string>();
      const { w } = play(tonightPlan(s), s, { sleeps: s % 2 === 0, upper: 0.4 }, (n) => {
        for (const t of n.trains) if (t.kind !== 'sleeper') seen.add(t.spec.label);
        for (const e of n.events) if (e.type === 'ship' && !e.train.tripped && e.train.cars.every((c) => c.engine || c.cleared)) whole.add(e.train.spec.label);
      });
      const { shipped, half, letGo, abandoned, byKind } = w.stats;
      expect(half.filter((l) => shipped.includes(l) || abandoned.includes(l))).toEqual([]);
      expect(new Set(shipped).size).toBe(shipped.length);
      expect(abandoned.filter((l) => shipped.includes(l))).toEqual([]);
      const by = Object.values(byKind);
      expect(by.reduce((n, k) => n + k.shipped, 0)).toBe(shipped.length);
      expect(by.reduce((n, k) => n + k.half, 0)).toBe(half.length);
      expect(by.reduce((n, k) => n + k.abandoned + k.passed, 0)).toBe(letGo);
      // The board uses the words the game used at the time: only a whole, clean ride is SHIPPED.
      expect([...shipped].sort()).toEqual([...whole].sort());
      for (const l of [...shipped, ...half]) expect(seen.has(l)).toBe(true);
    }
  });

  it('asks the Dispatcher early enough to wait for it', () => {
    for (const s of seeds.slice(0, 10)) {
      for (const sleeps of [true, false]) {
        const at: Record<string, number> = {};
        const w = new World(tonightPlan(s), s);
        const bot = new Bot(w, { sleeps, upper: 0.4 }, makeRng(s));
        let slept = -1;
        for (let t = 0; t < 200 && !w.ended; t += T.DT) {
          bot.update(T.DT);
          w.step(T.DT);
          for (const e of w.events.splice(0)) {
            if (e.type === 'needNote') slept = w.stats.sleptMinutes;
            at[e.type === 'act' ? `act${e.act}` : e.type] ??= t;
          }
        }
        expect(at.act2! - at.needAdapt!).toBeGreaterThan(9);
        expect(at.dawn! - at.needNote!).toBeGreaterThan(7);
        // Nothing the note says about sleep can go stale.
        expect(w.stats.sleptMinutes).toBe(slept);
      }
    }
  });

  it('slows down for the first Sleeper and the first fall', () => {
    const w = new World(tonightPlan(5), 5);
    const bot = new Bot(w, { sleeps: false, upper: 0 }, makeRng(1));
    let board = 1;
    for (let i = 0; i < 120 * 60; i++) { bot.update(T.DT); w.step(T.DT); for (const e of w.events.splice(0)) if (e.type === 'board' && e.first) board = w.timeScale; }
    expect(board).toBeLessThan(0.6);
    const f = new World(tonightPlan(5), 5);
    f.input.dive = true;
    let slowest = 1;
    for (let i = 0; i < 240 && !f.onReel; i++) { f.step(T.DT); slowest = Math.min(slowest, f.timeScale); }
    expect(f.onReel).toBe(true);
    expect(slowest).toBeLessThan(0.4);
  });

  it('is the same night for everyone on the same seed', () => {
    const run = () => play(tonightPlan(42), 42, { sleeps: true, upper: 0.4 }).w.stats;
    expect(run()).toEqual(run());
  });
});

it('counts the first train as shipped when you hop its notification and ride on', () => {
  for (const seed of [1, 2, 3, 28, 77]) {
    const w = new World(tonightPlan(seed), seed);
    const bot = new Bot(w, { sleeps: false, upper: 0 }, makeRng(seed));
    let first: { full: boolean } | null = null;
    while (!first) {
      bot.update(T.DT);
      w.step(T.DT);
      for (const e of w.events.splice(0)) if (e.type === 'ship') first ??= e;
    }
    expect(first.full).toBe(true);
    expect(w.stats.trips).toBe(0);
  }
});
