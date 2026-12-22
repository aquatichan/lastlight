import type { Kind, KindTally, NightPlan, NightStats, TrainSpec } from '../../shared/schema.js';
import { makeRng, type Rng } from '../../shared/rng.js';
import * as T from './tuning.js';

export interface Hazard { at: number; hit: boolean; icon: number }
export interface Hatch { spec: TrainSpec }
export interface Car {
  x: number; w: number; engine: boolean; index: number;
  detached: boolean; drift: number; detachAt: number;
  cleared: boolean; hazards: Hazard[]; hatch?: Hatch; dip: number; dipV: number;
}
export interface Train {
  id: number; track: 0 | 1; kind: Kind | 'sleeper'; spec: TrainSpec; cars: Car[];
  armed: boolean; ridden: boolean; cleared: number; shipped: boolean; pinned: boolean; slack: number;
}

export type GameEvent =
  | { type: 'jump' | 'dive' | 'dawn' | 'sleeperNear' | 'wake' | 'needAdapt' }
  | { type: 'land'; hard: boolean; reel: boolean }
  | { type: 'car'; index: number }
  | { type: 'ship'; train: Train; points: number; combo: number; full: boolean }
  | { type: 'trip' }
  | { type: 'leap' }
  | { type: 'save'; points: number }
  | { type: 'detach'; mine: boolean; x: number; track: number }
  | { type: 'reel'; fell: boolean }
  | { type: 'reelTick'; points: number }
  | { type: 'sleep'; chosen: string; gone: string[]; from: number; to: number }
  | { type: 'act'; act: number }
  | { type: 'say'; line: string };

export interface Input { held: boolean; jump: boolean; dive: boolean }

export type Mark = 'ship' | 'sleep' | 'reel';

export class World {
  readonly input: Input = { held: false, jump: false, dive: false };
  readonly events: GameEvent[] = [];
  trains: Train[] = [];
  time = 0;
  minute = 0;
  act = 0;
  odo = 0;
  score = 0;
  combo = 0;
  fatigue = 0;
  ended = false;

  y: number = T.ROOF[1];
  vy = 0;
  grounded = true;
  onReel = false;
  on: Train | null = null;
  car: Car | null = null;
  launched = false;
  diving = false;
  tripT = 0;
  tripAir = 0;
  boostT = 0;
  slowT = 0;
  slowTo = 1;
  sleepT = -1;
  sleepFrom = 0;
  sleepTo = 0;
  sleepInfo: { chosen: string; gone: string[] } | null = null;
  reelTitles: string[];
  reelScroll = 0;

  readonly marks: Mark[] = [];
  readonly becauses: string[] = [];
  readonly stats: NightStats = {
    shipped: [], abandoned: [], letGo: 0, trips: 0, reelSeconds: 0, reelFalls: 0, sleptMinutes: 0, chosen: [], score: 0,
    byKind: { quick: { shipped: 0, abandoned: 0, passed: 0 }, local: { shipped: 0, abandoned: 0, passed: 0 }, long: { shipped: 0, abandoned: 0, passed: 0 } },
  };

  private rng: Rng;
  private queue: TrainSpec[];
  private pool: TrainSpec[];
  private finalAct: NightPlan | null = null;
  private frontier: [number, number] = [900, -200];
  private nextId = 1;
  private coyote = 0;
  private buffer = 0;
  private diveBuffer = 0;
  private ignoreTrack = -1;
  private reelStay = 0;
  private reelTickT = 0;
  private sleepers = 0;
  private grace = 0;
  private spawned = 0;
  private leaping = false;
  private lastTrain: Train | null | undefined = undefined;

  constructor(plan: NightPlan, seed: number) {
    this.rng = makeRng(seed);
    this.queue = [...plan.trains];
    this.pool = [...plan.trains];
    this.reelTitles = plan.reel_titles.length ? plan.reel_titles : ['one more then sleep'];
    if (plan.because) this.becauses.push(plan.because);
    this.on = this.addTrain(1, this.take(1), -90);
    this.car = this.on.cars[0]!;
    this.on.ridden = true;
    this.fill();
  }

  get runSpeed(): number { return T.lerp(T.RUN_MIN, T.RUN_MAX, T.clamp(this.minute / T.NIGHT_MIN)); }
  get pace(): number {
    const trip = this.tripT > 0.34 ? 0.05 : T.lerp(1, 0.05, this.tripT / 0.34);
    return trip * (this.boostT > 0 ? 1.35 : 1);
  }
  get timeScale(): number { return this.slowT > 0 ? T.lerp(1, this.slowTo, T.smooth(Math.min(1, this.slowT / 0.18))) : 1; }
  get sleeping(): boolean { return this.sleepT >= 0; }
  get rest(): number { return T.restMultiplier(this.stats.sleptMinutes); }
  get finalScore(): number { return Math.round((this.score * this.rest) / 10) * 10; }

  /** Swap in a better plan for the rest of the night, used when Gemini answers after boarding. */
  setNight(plan: NightPlan): void {
    this.queue = [...plan.trains];
    this.pool = [...plan.trains];
    if (plan.reel_titles.length) this.reelTitles = plan.reel_titles;
    this.becauses[0] = plan.because;
  }

  /** The adapted last act. Safe to call at any time; it takes effect when the coast begins. */
  setFinalAct(plan: NightPlan): void { this.finalAct = plan; if (this.act === 2) this.applyFinalAct(); }
  get hasFinalAct(): boolean { return this.finalAct !== null; }

  private applyFinalAct(): void {
    const plan = this.finalAct;
    if (!plan) return;
    this.finalAct = null;
    if (plan.trains.length) { this.queue = [...plan.trains]; this.pool = [...plan.trains]; }
    if (plan.reel_titles.length) this.reelTitles = plan.reel_titles;
    this.becauses.push(plan.because);
    this.events.push({ type: 'say', line: plan.line });
  }

  /* ---------- composing track ---------- */

  private refill(): void {
    if (this.queue.length < 6) {
      const active = new Set(this.trains.map((t) => t.spec.label));
      const done = new Set(this.stats.shipped);
      const again = this.pool.filter((s) => !done.has(s.label) && !active.has(s.label) && !this.queue.includes(s));
      this.queue.push(...(again.length ? again : this.pool));
    }
  }

  /** Prefer a train unlike the one running alongside, so the two tracks are a real choice. */
  private take(track: 0 | 1): TrainSpec {
    this.refill();
    const other = this.trains.findLast((t) => t.track !== track);
    const i = this.queue.slice(0, 3).findIndex((s) => s.kind !== other?.kind);
    return this.queue.splice(Math.max(0, i), 1)[0]!;
  }

  private addTrain(track: 0 | 1, spec: TrainSpec, tail: number, kind: Kind | 'sleeper' = spec.kind): Train {
    const { n, w } = T.CARS[kind];
    const cars: Car[] = [];
    let x = tail;
    for (let i = 0; i <= n; i++) {
      const engine = i === n;
      const cw = engine ? T.ENGINE_W : w;
      cars.push({ x, w: cw, engine, index: i, detached: false, drift: 0, detachAt: Infinity, cleared: false, hazards: [], dip: 0, dipV: 0 });
      x += cw + T.CAR_GAP;
    }
    const train: Train = { id: this.nextId++, track, kind, spec, cars, armed: false, ridden: false, cleared: 0, shipped: false, pinned: false, slack: T.SLACK[spec.urgency] ?? 0.8 };
    this.frontier[track] = x - T.CAR_GAP;
    if (kind !== 'sleeper' && this.spawned++ > 0) this.addHazards(train, tail);
    this.trains.push(train);
    return train;
  }

  private addHazards(train: Train, tail: number): void {
    const chance = this.spawned < 4 ? 0.3 : 0.38 + 0.3 * (this.minute / T.NIGHT_MIN);
    let last = -Infinity;
    for (const car of train.cars) {
      if (car.engine) continue;
      const at = car.w * (0.35 + this.rng() * 0.4);
      const abs = car.x - tail + at;
      if (abs < 350 || abs - last < 330 || this.rng() > chance) continue;
      car.hazards.push({ at, hit: false, icon: Math.floor(this.rng() * 4) });
      last = abs;
    }
  }

  private fill(): void {
    const ahead = 1900;
    const pace = this.runSpeed / T.RUN_MIN;
    for (let guard = 0; this.frontier[1] < ahead && guard < 8; guard++) {
      const tail = this.frontier[1] + (165 + this.rng() * 65) * pace;
      const due = T.SLEEPER_AT[this.sleepers];
      if (due !== undefined && this.minute >= due - 8 && this.minute < T.SLEEP_LATEST - 40) {
        this.sleepers++;
        this.refill();
        const specs = this.queue.splice(0, 3).sort((a, b) => a.stake - b.stake);
        const sleeper = this.addTrain(1, { label: 'SLEEPER', kind: 'long', urgency: 1, stake: 0 }, tail, 'sleeper');
        specs.forEach((spec, i) => { sleeper.cars[i + 1]!.hatch = { spec }; });
        this.clearAbove(tail);
        this.events.push({ type: 'sleeperNear' });
      } else {
        this.addTrain(1, this.take(1), tail);
      }
    }
    for (let guard = 0; this.frontier[0] < ahead && guard < 8; guard++) {
      const lull = this.rng() < 0.22 ? 480 : 0;
      this.addTrain(0, this.take(0), this.frontier[0] + (170 + this.rng() * 90 + lull) * pace);
    }
  }

  /** The choice to sleep gets the stage to itself: nothing runs above a Sleeper unless it was already in view. */
  private clearAbove(tail: number): void {
    const unseen = (t: Train) => t.track === 0 && t.cars[0]!.x > Math.max(1250, tail - 250);
    for (const t of this.trains) if (unseen(t)) this.queue.push(t.spec);
    this.trains = this.trains.filter((t) => !unseen(t));
    const above = this.trains.findLast((t) => t.track === 0)?.cars.at(-1);
    this.frontier[0] = Math.max(above ? above.x + above.w : 0, this.frontier[1] - 260);
  }

  /* ---------- stepping ---------- */

  step(real: number): void {
    if (this.ended) return;
    const dt = real * this.timeScale;
    this.slowT = Math.max(0, this.slowT - real);
    this.time += dt;
    if (this.sleeping) { this.stepSleep(real); this.clearEdges(); return; }

    this.stepClock(dt);
    this.tripT = Math.max(0, this.tripT - dt);
    this.boostT = Math.max(0, this.boostT - dt);
    const move = this.runSpeed * this.pace * dt;
    this.odo += move;
    this.stepTrains(move, dt);
    this.stepRunner(dt);
    this.fill();
    this.clearEdges();
  }

  private clearEdges(): void { this.input.jump = false; this.input.dive = false; }

  private stepClock(dt: number): void {
    this.minute += dt * T.CLOCK_RATE * (this.onReel ? T.REEL_RATE : 1);
    this.fatigue = T.clamp(this.fatigue + (dt / T.FATIGUE_SECONDS) * (this.onReel ? 1.6 : 1));
    this.checkAct();
    if (this.minute >= T.NIGHT_MIN) {
      this.minute = T.NIGHT_MIN - 0.01;
      this.grace += dt;
      // The last train always lets you finish. Then you land somewhere, and it's morning.
      if (this.lastTrain === undefined) this.lastTrain = this.on && this.on.kind !== 'sleeper' ? this.on : null;
      const riding = this.lastTrain !== null && this.on === this.lastTrain;
      if ((this.grounded && !riding && this.tripT === 0) || this.grace > 8) this.finish();
    }
  }

  private checkAct(): void {
    const next = this.act + 1;
    if (next > 2 || this.minute < T.ACTS[next]!) return;
    this.act = next;
    this.events.push({ type: 'act', act: next });
    if (next === 1) this.events.push({ type: 'needAdapt' });
    if (next === 2) this.applyFinalAct();
  }

  private finish(): void {
    this.minute = T.NIGHT_MIN;
    for (const t of this.trains) if (t.ridden || t.cars[0]!.x < 700) this.retire(t);
    this.stats.score = this.finalScore;
    this.ended = true;
    this.events.push({ type: 'dawn' });
  }

  private retire(t: Train): void {
    if (t.shipped || t.kind === 'sleeper') return;
    const tally: KindTally = this.stats.byKind[t.kind];
    this.stats.letGo++;
    if (t.cleared > 0) { tally.abandoned++; this.stats.abandoned.push(t.spec.label); } else tally.passed++;
  }

  private stepTrains(move: number, dt: number): void {
    this.frontier[0] -= move;
    this.frontier[1] -= move;
    for (const t of this.trains) {
      if (!t.armed && t.cars[0]!.x <= 0 && t.kind !== 'sleeper') {
        t.armed = true;
        for (const c of t.cars) if (!c.engine) c.detachAt = this.time + Math.max(0, c.x + c.w) / this.runSpeed + t.slack;
      }
      for (const c of t.cars) {
        if (!c.detached && this.time >= c.detachAt && !t.shipped) {
          c.detached = true;
          c.drift = 330;
          this.events.push({ type: 'detach', mine: this.car === c && this.grounded, x: c.x + c.w, track: t.track });
        }
        if (c.detached) c.drift = Math.max(170, c.drift - 420 * dt);
        c.x -= move + (c.detached ? c.drift * dt : 0);
        c.dipV += (-c.dip * 420 - c.dipV * 22) * dt;
        c.dip += c.dipV * dt;
      }
    }
    const gone = (t: Train) => { const e = t.cars.at(-1)!; return e.x + e.w < -900; };
    for (const t of this.trains) if (gone(t)) this.retire(t);
    this.trains = this.trains.filter((t) => !gone(t));
  }

  /** The car under the runner's feet on a track, allowing for a small overhang. */
  private carAt(track: number, reach: number): [Train, Car] | null {
    for (const t of this.trains) {
      if (t.track !== track) continue;
      for (const c of t.cars) if (c.x - reach <= 0 && c.x + c.w + reach >= 0) return [t, c];
    }
    return null;
  }

  private stepRunner(dt: number): void {
    const inp = this.input;
    this.buffer = inp.jump ? T.BUFFER : Math.max(0, this.buffer - dt);
    this.diveBuffer = inp.dive ? 0.24 : Math.max(0, this.diveBuffer - dt);
    this.coyote = this.grounded ? T.COYOTE : Math.max(0, this.coyote - dt);
    this.tripAir = Math.max(0, this.tripAir - dt);

    if (this.grounded) this.stepGrounded(dt);
    if (this.sleeping) return;

    if (this.buffer > 0 && (this.grounded || this.coyote > 0)) this.jump();
    else if (inp.dive && !this.grounded && !this.diving) this.dive();

    if (!this.grounded) this.stepAir(dt);
    this.stepHazards();
  }

  private stepGrounded(dt: number): void {
    if (this.onReel) { this.stepReel(dt); return; }
    const track = this.on!.track;
    const under = this.carAt(track, T.CAR_GAP);
    if (!under) { this.leaveRoof(); return; }
    const [train, car] = under;
    if (this.car !== car) {
      if (this.car && this.on === train && !this.car.cleared && car.index > this.car.index) this.clearCar(train, this.car);
      this.car = car;
    }
    this.on = train;
    if (car.engine && car.x + 62 <= 0) { this.ship(train); return; }

    if (train.kind === 'sleeper') {
      const hatch = this.hatchUnder(car);
      if (hatch && this.diveBuffer > 0) { this.sleep(hatch); return; }
      this.input.dive = false;
    } else if (this.input.dive) {
      this.ignoreTrack = track;
      this.leaveRoof();
      this.vy = 260;
      this.diving = true;
      this.events.push({ type: 'dive' });
      this.input.dive = false;
    }
  }

  hatchUnder(car: Car): Hatch | null {
    return car.hatch && Math.abs(car.x + car.w / 2) <= T.HATCH_REACH ? car.hatch : null;
  }

  private leaveRoof(): void {
    this.grounded = false;
    this.vy = 0;
    this.launched = false;
    this.leaping = !!this.car?.detached;
    this.on = null;
    this.car = null;
  }

  private clearCar(train: Train, car: Car): void {
    car.cleared = true;
    train.cleared++;
    if (train.kind === 'sleeper') return;
    this.score += 10;
    this.events.push({ type: 'car', index: train.cleared });
  }

  private jump(): void {
    if (this.car) { this.car.dipV -= 60; }
    const detached = !!this.car?.detached;
    if (this.on && this.car && !this.car.cleared && this.car.x + this.car.w < 60) this.clearCar(this.on, this.car);
    this.grounded = false;
    this.launched = false;
    this.diving = false;
    this.ignoreTrack = -1;
    this.vy = -T.JUMP_V;
    this.buffer = 0;
    this.coyote = 0;
    this.on = null;
    this.car = null;
    this.onReel = false;
    this.leaping = detached;
    this.events.push({ type: 'jump' });
    if (detached) { this.slowT = 0.5; this.slowTo = 0.4; this.events.push({ type: 'leap' }); }
  }

  private dive(): void {
    this.diving = true;
    this.launched = false;
    this.vy = Math.max(this.vy, T.DIVE_V);
    this.slowT = Math.min(this.slowT, 0.08);
    this.events.push({ type: 'dive' });
  }

  private ship(train: Train): void {
    train.shipped = true;
    const total = train.cars.length - 1;
    const portion = Math.max(0.3, train.cleared / total);
    this.grounded = false;
    this.on = null;
    this.car = null;
    this.launched = true;
    this.diving = false;
    this.ignoreTrack = -1;
    this.leaping = false;
    this.vy = -T.LAUNCH_V;
    this.slowT = 0.55;
    this.slowTo = 0.55;
    if (train.kind === 'sleeper') { this.events.push({ type: 'jump' }); return; }
    this.combo++;
    const points = Math.round((train.spec.stake * 100 * portion * (1 + 0.25 * Math.min(8, this.combo - 1)) * (train.pinned ? 3 : 1)) / 10) * 10;
    this.score += points;
    this.stats.shipped.push(train.spec.label);
    this.stats.byKind[train.kind].shipped++;
    this.marks.push('ship');
    this.events.push({ type: 'ship', train, points, combo: this.combo, full: portion > 0.99 });
  }

  gravity(vy: number, held: boolean): number {
    if (this.launched) return vy > 0 && held ? T.FLOAT_G : T.LAUNCH_G;
    return vy < 0 ? T.GRAVITY_UP : T.GRAVITY_DOWN;
  }

  private stepAir(dt: number): void {
    if (!this.launched && !this.diving && this.vy < 0 && !this.input.held) this.vy *= Math.pow(T.JUMP_CUT, dt * 26);
    const before = this.y;
    this.vy = Math.min(1700, this.vy + this.gravity(this.vy, this.input.held) * dt);
    this.y += this.vy * dt;
    if (this.vy < 0) return;
    for (let track = 0; track < 2; track++) {
      const roof = T.ROOF[track]!;
      if (before > roof + 1 || this.y < roof || track === this.ignoreTrack) continue;
      if (track === 0 && this.diving) continue;
      const hit = this.carAt(track, 14);
      if (hit) { this.land(track, hit); return; }
    }
    if (this.y >= T.ROOF[2]) this.landReel();
  }

  private land(track: number, [train, car]: [Train, Car]): void {
    const hard = this.vy > 1100;
    const dived = this.diving;
    this.y = T.ROOF[track]!;
    car.dipV += Math.min(150, this.vy * 0.11);
    this.vy = 0;
    this.grounded = true;
    this.launched = false;
    this.diving = false;
    this.ignoreTrack = -1;
    this.on = train;
    this.car = car;
    train.ridden = true;
    this.events.push({ type: 'land', hard, reel: false });
    if (this.leaping && !car.detached) {
      this.score += 50;
      this.boostT = 0.7;
      this.events.push({ type: 'save', points: 50 });
    }
    this.leaping = false;
    if (train.kind === 'sleeper' && dived) {
      const hatch = this.hatchUnder(car);
      if (hatch) this.sleep(hatch);
      else this.diveBuffer = 0;
    }
  }

  private landReel(): void {
    const hard = this.vy > 1100;
    const chosen = this.diving && this.ignoreTrack === 1;
    this.y = T.ROOF[2];
    this.vy = 0;
    this.grounded = true;
    this.launched = false;
    this.diving = false;
    this.leaping = false;
    this.ignoreTrack = -1;
    this.on = null;
    this.car = null;
    this.onReel = true;
    this.reelStay = 0;
    this.reelTickT = 0.25;
    this.combo = 0;
    this.stats.reelFalls++;
    this.marks.push('reel');
    this.events.push({ type: 'land', hard, reel: true }, { type: 'reel', fell: !chosen });
  }

  private stepReel(dt: number): void {
    this.stats.reelSeconds += dt;
    this.reelTickT -= dt;
    if (this.reelTickT > 0) return;
    this.reelTickT += 0.4;
    const points = Math.round(36 * Math.pow(0.72, this.reelStay++));
    if (points <= 0) { this.events.push({ type: 'reelTick', points: 0 }); return; }
    this.score += points;
    this.events.push({ type: 'reelTick', points });
  }

  private stepHazards(): void {
    if (this.tripAir > 0 || !this.grounded || !this.on) return;
    for (const c of this.on.cars) {
      for (const h of c.hazards) {
        if (h.hit || Math.abs(c.x + h.at) > 18) continue;
        h.hit = true;
        this.tripT = 0.6;
        this.tripAir = 0.7;
        this.stats.trips++;
        this.events.push({ type: 'trip' });
        return;
      }
    }
  }

  /* ---------- sleep ---------- */

  private sleep(hatch: Hatch): void {
    const sleeper = this.on!;
    const spec = hatch.spec;
    const others = sleeper.cars.flatMap((c) => (c.hatch && c.hatch !== hatch ? [c.hatch.spec.label] : []));
    this.refill();
    const missed = this.queue.splice(0, 2).map((s) => s.label);
    const gone = [...others, ...missed];
    for (const t of this.trains) this.retire(t);
    this.stats.letGo += gone.length;
    this.stats.chosen.push(spec.label);
    this.marks.push('sleep');
    this.sleepT = 0;
    this.sleepFrom = this.minute;
    this.sleepTo = Math.max(this.minute + 20, Math.min(T.SLEEP_LATEST, this.minute + T.SLEEP_MIN));
    this.sleepInfo = { chosen: spec.label, gone };
    this.pending = spec;
    this.y = T.ROOF[1];
    this.events.push({ type: 'sleep', chosen: spec.label, gone, from: this.sleepFrom, to: this.sleepTo });
  }
  private pending: TrainSpec | null = null;

  private stepSleep(dt: number): void {
    this.sleepT += dt;
    this.minute = T.lerp(this.sleepFrom, this.sleepTo, T.smooth((this.sleepT - 0.5) / (T.WAKE_AT - 0.6)));
    if (this.pending && this.sleepT >= T.WAKE_AT) {
      this.stats.sleptMinutes += Math.round(this.sleepTo - this.sleepFrom);
      this.fatigue = 0;
      this.trains = [];
      this.checkAct();
      const train = this.addTrain(1, this.pending, -70);
      train.pinned = true;
      train.ridden = true;
      train.slack = T.SLACK[1];
      this.frontier[0] = 700;
      this.on = train;
      this.car = train.cars[0]!;
      this.grounded = true;
      this.vy = 0;
      this.pending = null;
      this.tripT = 0;
      this.fill();
      this.events.push({ type: 'wake' });
    }
    if (this.pending === null && this.sleepT >= T.SLEEP_SECONDS) this.sleepT = -1;
    else if (this.pending === null) {
      // The train is already moving under you while your eyes open.
      const move = this.runSpeed * 0.45 * dt;
      this.odo += move;
      this.stepTrains(move, dt);
    }
  }
}
