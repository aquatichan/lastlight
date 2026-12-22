import type { World } from './world.js';
import * as T from './tuning.js';

export interface BotStyle { sleeps: boolean; upper: number; clumsy?: number }

type Plan = 'none' | 'hold' | 'dive';

/** Plays the real game through the same inputs a person has. Used by the title screen and the tests. */
export class Bot {
  private plan: Plan = 'none';
  private holdFor = 0;
  private wasAir = false;
  constructor(private w: World, private style: BotStyle, private rng: () => number) {}

  /** Where would we come down if we did this from here? */
  private predict(plan: Plan, hop?: number): number {
    const w = this.w;
    let { y, vy } = w;
    const diving = plan === 'dive';
    if (diving) vy = Math.max(vy, T.DIVE_V);
    if (hop !== undefined) vy = -T.JUMP_V;
    for (let t = 0; t < 2.2; t += 1 / 60) {
      const g = diving ? T.GRAVITY_DOWN : w.gravity(vy, hop === undefined ? plan === 'hold' : t < hop);
      if (hop !== undefined && vy < 0 && t >= hop) vy *= Math.pow(T.JUMP_CUT, 26 / 60);
      const before = y;
      vy = Math.min(1700, vy + g / 60);
      y += vy / 60;
      if (vy < 0) continue;
      for (const track of diving ? [1] : [0, 1]) {
        const roof = T.ROOF[track]!;
        if (before > roof + 1 || y < roof) continue;
        const shift = w.runSpeed * t;
        const ok = w.trains.some((tr) => tr.track === track && tr.cars.some((c) => {
          const x = c.x - shift - (c.detached ? c.drift * t : 0);
          return x <= -12 && x + c.w >= 24 && !c.hazards.some((h) => !h.hit && Math.abs(x + h.at - 20) < 70);
        }));
        if (ok) return track;
      }
      if (y >= T.ROOF[2]) return 2;
    }
    return 2;
  }

  update(dt: number): void {
    const w = this.w;
    const inp = w.input;
    if (w.sleeping || w.ended) { inp.held = false; return; }
    this.holdFor -= dt;

    if (w.grounded) {
      if (this.wasAir) { inp.held = false; this.holdFor = 0; }
      this.wasAir = false;
      if (w.onReel) {
        const over = w.trains.some((t) => t.track === 1 && t.cars.some((c) => c.x < w.runSpeed * 0.32 && c.x + c.w > w.runSpeed * 0.75));
        if (over && w.stats.reelSeconds % 1 > 0.3) this.hop(0.5);
        return;
      }
      const on = w.on!;
      const car = w.car!;
      if (on.kind === 'sleeper' && this.style.sleeps) {
        const best = Math.max(...on.cars.map((c) => c.hatch?.spec.stake ?? 0));
        const h = w.hatchUnder(car);
        if (h && h.spec.stake === best && Math.abs(car.x + car.w / 2) < 40) inp.dive = true;
        return;
      }
      const speed = w.runSpeed * w.pace;
      for (const c of on.cars) {
        for (const h of c.hazards) {
          const d = c.x + h.at;
          if (!h.hit && d > 0 && d < speed * 0.2 + 18) {
            if (this.rng() < (this.style.clumsy ?? 0)) continue;
            this.hop(0.05);
            return;
          }
        }
      }
      const next = on.cars[car.index + 1];
      if (car.detached && next && next.x - (car.x + car.w) > 12 && car.x + car.w < 46) this.hop(0.3);
      return;
    }

    if (!this.wasAir) {
      this.wasAir = true;
      this.plan = 'none';
      this.decided = false;
    }
    // Keep reconsidering all the way down, as a person does.
    if (w.launched && w.vy > -300) {
      if (!this.decided) { this.decided = true; this.wantUpper = this.rng() < this.style.upper; }
      const sleeperHere = w.trains.some((t) => t.kind === 'sleeper' && t.cars[0]!.x < 500 && t.cars.at(-1)!.x > 200);
      const want = this.wantUpper && !(sleeperHere && this.style.sleeps) ? 0 : 1;
      const options = (['none', 'hold', 'dive'] as Plan[])
        .filter((p) => p !== 'dive' || !sleeperHere || this.style.sleeps)
        .map((p) => [p, this.predict(p)] as const).filter(([, at]) => at < 2);
      const best = options.find(([, at]) => at === want) ?? options[0];
      this.plan = best?.[0] ?? 'hold';
      if (this.plan === 'dive') inp.dive = true;
    }
    // A plain jump that's going to miss can still be turned into a dive.
    if (!w.launched && !w.diving && w.vy > 0 && this.predict('none') === 2 && this.predict('dive') < 2) inp.dive = true;
    inp.held = this.plan === 'hold' || this.holdFor > 0;
  }
  private decided = false;
  private wantUpper = false;

  /** Jumps for about this long, or for whatever length comes down on a roof. */
  private hop(want: number): void {
    const hold = this.w.onReel ? want : [want, 0.05, 0.15, 0.3, 0.45].find((h) => this.predict('none', h) < 2) ?? want;
    this.w.input.jump = true;
    this.w.input.held = true;
    this.holdFor = hold;
  }
}
