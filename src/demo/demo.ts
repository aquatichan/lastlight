import { fallbackPlan, tonightPlan } from '../../shared/director.js';
import { makeRng } from '../../shared/rng.js';
import { validatePlan, type NightPlan } from '../../shared/schema.js';
import { Bot, type BotStyle } from '../sim/bot.js';
import * as T from '../sim/tuning.js';
import { World, type GameEvent } from '../sim/world.js';
import tape from './tape.json' with { type: 'json' };

/**
 * ?demo=1: the video, played by the game. Two seeded nights, driven through the same inputs a person has,
 * cut to the narration in docs/narration.srt. Gemini's answers for these exact nights were recorded
 * from the live server into tape.json, so every take comes out the same.
 */

const plan = (raw: unknown, mode: 'build' | 'adapt' | 'note'): NightPlan => {
  const p = validatePlan(raw, mode);
  if (!p) throw new Error(`demo tape: ${mode}`);
  return p;
};
export const TAPE = { model: tape.model, plate: tape.plate, build: plan(tape.build, 'build'), adapt: plan(tape.adapt, 'adapt'), note: plan(tape.note, 'note') };

/** When each shot starts, in seconds of narration. */
export const CUT = {
  card: -3.4, title: 12, run: 15.65, bridge: 34.95, coast: 40.95, local: 43.9, gemini: 48.9, sleeper: 48.9, plate: 62.6, send: 65, dawn: 67.4, six: 68.7, outro: 76.7, end: 81.4,
} as const;
const RUN_SEED = 17628;
const NIGHT_SEED = 28;

export interface DemoHost {
  /** The title card before the voice, and the end card after it. Null takes it away. */
  card(which: 'open' | 'close' | null): void;
  /** The narration's first word is on its way. */
  voice(): void;
  /** The flap board on its own over the yard. Null puts the real title screen back. */
  opening(word: string | null): void;
  night(world: World, sign: boolean): void;
  event(e: GameEvent): void;
  say(line: string): void;
  lamp(gemini: boolean): void;
  plate(): void;
  type(text: string): void;
  send(): void;
}

/** The second night: sleeps on the first Sleeper and the last, and runs past the one in between. */
class Night {
  readonly world = new World(tonightPlan(NIGHT_SEED), NIGHT_SEED);
  private style: BotStyle = { sleeps: true, upper: 0.4 };
  private bot = new Bot(this.world, this.style, makeRng(NIGHT_SEED));
  /** What the local dispatcher would have said with the same facts. */
  local = '';
  steps = 0;

  drive(dt: number): void {
    this.steps++;
    this.style.sleeps = this.world.minute < 60 || this.world.minute > 200;
    this.bot.update(dt);
  }
  /** Plays on without a screen. */
  skipTo(step: number, seen: (e: GameEvent) => void = () => {}): void {
    while (!this.world.ended && this.steps < step) {
      this.drive(T.DT);
      this.world.step(T.DT);
      for (const e of this.world.events.splice(0)) {
        seen(e);
        if (e.type !== 'needAdapt') continue;
        this.local = fallbackPlan({ mode: 'adapt', stats: this.world.stats }).line;
        this.world.setFinalAct(TAPE.adapt);
      }
    }
  }
}

export class Demo {
  t: number = CUT.card;
  rolling = false;
  /** The night on screen, once there is one. */
  private drive: ((dt: number) => void) | null = null;
  private held: GameEvent | null = null;
  private next = 0;
  private cues: [number, () => void][];
  private typed = 0;
  readonly run: World;
  readonly night = new Night();
  private runBot: Bot;

  constructor(private host: DemoHost) {
    this.run = new World(tonightPlan(RUN_SEED), RUN_SEED);
    this.runBot = new Bot(this.run, { sleeps: false, upper: 0.3 }, makeRng(RUN_SEED));
    // Rehearse the second night once to learn when the coast and the dawn come, then play it up to its cut.
    const rehearsal = new Night();
    let coast = 0;
    rehearsal.skipTo(Infinity, (e) => { if (e.type === 'act' && e.act === 2) coast = rehearsal.steps; });
    const dawn = rehearsal.steps;
    const before = (from: number, to: number) => Math.round((to - from) / T.DT);
    this.night.skipTo(coast - before(CUT.bridge, CUT.coast));
    this.cues = [
      [CUT.card, () => host.card('open')],
      [0, () => { host.card(null); host.opening(''); host.voice(); }],
      [3.7, () => host.opening('APPLICATION')],
      [4.7, () => host.opening('HACKATHON')],
      [5.55, () => host.opening('SCHOLARSHIP')],
      [7.1, () => host.opening('11:48 PM')],
      [9.3, () => host.opening('3:52 AM')],
      [CUT.title, () => host.opening(null)],
      [CUT.run, () => { host.lamp(true); host.night(this.run, true); this.drive = this.firstRun(); }],
      [CUT.bridge, () => { host.night(this.night.world, false); this.drive = (dt) => this.night.drive(dt); }],
      [37.3, () => host.say(TAPE.adapt.line)],
      [CUT.local, () => { host.lamp(false); host.say(this.night.local); }],
      [CUT.gemini, () => { host.lamp(true); host.say(''); }],
      [CUT.sleeper, () => { if (this.held) host.event(this.held); this.held = null; }],
      [CUT.plate, () => { this.drive = null; host.plate(); }],
      [CUT.send, () => host.send()],
      [CUT.dawn, () => {
        this.night.skipTo(dawn - before(CUT.dawn, CUT.six));
        host.night(this.night.world, false);
        this.drive = (dt) => this.night.drive(dt);
      }],
      [CUT.outro, () => host.card('close')],
    ];
  }

  /** Called before every fixed step of the game, so a slow machine can't change what happens. */
  step(dt: number): void {
    if (!this.rolling) return;
    this.t += dt;
    while (this.next < this.cues.length && this.t >= this.cues[this.next]![0]) this.cues[this.next++]![1]();
    if (this.t > CUT.plate + 0.35 && this.t < CUT.send) {
      const n = Math.min(TAPE.plate.length, Math.floor((this.t - CUT.plate - 0.35) * 32));
      if (n !== this.typed) { this.typed = n; this.host.type(TAPE.plate.slice(0, n)); }
    }
    this.drive?.(dt);
  }

  /** True when the demo is keeping this event for a better moment. */
  keeps(e: GameEvent): boolean {
    if (this.drive === null) return false;
    // Gemini's line is said while the voice is describing it. The Sleeper's sign waits for "Then the blue train comes".
    if (e.type === 'say') return true;
    if (e.type === 'sleeperNear' && this.t < CUT.sleeper) { this.held = e; return true; }
    return false;
  }

  /** Two clean rides, then hands off the keys on a red train: its cars let go, and the feed is underneath. */
  private firstRun(): (dt: number) => void {
    let time = 0;
    let idle = false;
    return (dt) => {
      time += dt;
      const w = this.run;
      idle ||= time > 6 && w.stats.shipped.length + w.stats.half.length > 1 && w.grounded && w.on?.spec.urgency === 3 && w.on.track === 1;
      if (idle) w.input.held = false; else this.runBot.update(dt);
    };
  }
}

export interface Caption { from: number; to: number; text: string }
/** Each caption stays up until the next one when the gap is short, so the box doesn't blink between sentences. */
export function captions(srt: string): Caption[] {
  const sec = (s: string) => { const [h, m, r] = s.trim().replace(',', '.').split(':').map(Number); return h! * 3600 + m! * 60 + r!; };
  const list = srt.trim().split(/\n\s*\n/).map((block) => {
    const [, time, ...text] = block.split('\n');
    const [from, to] = time!.split('-->').map(sec);
    return { from: from!, to: to!, text: text.join(' ') };
  });
  return list.map((c, i) => ({ ...c, to: Math.min(list[i + 1]?.from ?? Infinity, c.to + 0.4) }));
}
