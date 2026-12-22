import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { captions, CUT, Demo, TAPE, type DemoHost } from '../src/demo/demo.js';
import * as T from '../src/sim/tuning.js';
import type { World } from '../src/sim/world.js';

/** Plays the whole demo with no screen and notes when things happen. */
function play() {
  const log: [number, string][] = [];
  let world: World | null = null;
  const at = (what: string) => log.push([demo.t, what]);
  const host: DemoHost = {
    card: (c) => at(`card ${c}`), voice: () => at('voice'),
    opening: (w) => at(`opening ${w}`), night: (w) => { world = w; at('night'); }, event: (e) => at(e.type), say: (l) => at(`say ${l}`),
    lamp: (g) => at(`lamp ${g}`), plate: () => { world = null; at('plate'); }, type: () => {}, send: () => at('send'),
  };
  const demo = new Demo(host);
  demo.rolling = true;
  while (demo.t < CUT.end) {
    demo.step(T.DT);
    const w = world as World | null;
    if (!w || w.ended) continue;
    w.step(T.DT);
    for (const e of w.events.splice(0)) if (!demo.keeps(e)) at(e.type === 'ship' ? `ship ${e.train.spec.label}${e.train.pinned ? ' waited' : ''}` : e.type === 'sleep' ? `sleep ${e.chosen}` : e.type);
  }
  return { log, demo };
}

const spoken = (line: string): number => {
  const srt = readFileSync(new URL('../docs/narration.srt', import.meta.url), 'utf8');
  const block = srt.split('\n\n').find((b) => b.includes(line))!;
  const [, h, m, s, ms] = /(\d+):(\d+):(\d+),(\d+)/.exec(block)!;
  return +h! * 3600 + +m! * 60 + +s! + +ms! / 1000;
};

it('lands every beat on its line of narration, the same way every time', () => {
  const { log, demo } = play();
  const after = (what: string, from: number) => log.find(([t, w]) => t >= from && w.startsWith(what))![0];
  const near = (t: number, line: string, early: number, late: number) => {
    expect(t, line).toBeGreaterThan(spoken(line) - early);
    expect(t, line).toBeLessThan(spoken(line) + late);
  };
  near(after('opening null', 1), 'This is REDEYE.', 0.3, 0.3);
  near(after('ship', CUT.run + 5), 'Ride one to the engine', 0.5, 2.6);
  near(after('detach', 22.7), 'the cars let go behind you', 0.2, 3.1);
  near(after('falling', CUT.run), 'Fall, and the feed catches you.', 0.6, 0.8);
  near(after('reel', CUT.run), 'Fall, and the feed catches you.', 0.2, 1.9);
  near(after('act', CUT.bridge), 'then plans the last stretch', 0.4, 1);
  near(after('lamp false', CUT.bridge), "If Gemini can't answer", 0.4, 0.8);
  near(after('sleeperNear', CUT.bridge), 'Then the blue train comes.', 1.6, 0);
  near(after('sleep SCHOLARSHIP', 50), 'close your eyes', 0, 3);
  near(after('wake', 50), 'When you wake up', 0.5, 1.2);
  near(after('ship SCHOLARSHIP waited', 56), 'Here, sleep is a move.', 0.5, 1.6);
  near(after('send', 60), 'and the Dispatcher builds', 0.4, 0.4);
  near(after('dawn', 60), 'At six, the sun comes up', 0.4, 0.5);
  expect(demo.night.world.stats.sleptMinutes).toBeGreaterThan(75);
  expect(play().log).toEqual(log);
  expect(TAPE.note.line).toContain('scholarship');
});

it('shows one caption at a time, for as long as its words are spoken', () => {
  const srt = readFileSync(new URL('../docs/narration.srt', import.meta.url), 'utf8');
  const list = captions(srt);
  expect(list).toHaveLength(25);
  list.forEach((c, i) => {
    expect(c.to - c.from, c.text).toBeGreaterThan(1.2);
    expect(c.text.length, c.text).toBeLessThan(64);
    if (i) expect(c.from).toBeGreaterThanOrEqual(list[i - 1]!.to);
  });
  expect(CUT.outro).toBeGreaterThan(list.at(-1)!.to);
});
