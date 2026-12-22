import type { Kind } from '../../shared/schema.js';

/** World units: the view is 720 tall and the runner is always at x = 0. y grows downward. */
export const VIEW_H = 720;
export const ROOF = [300, 430, 572] as const; // far track, near track, Reel
export const DT = 1 / 120;

export const RUN_MIN = 330;
export const RUN_MAX = 415;
export const GROUND_SPEED = 900;

export const JUMP_V = 1083;
export const GRAVITY_UP = 3000;
export const GRAVITY_DOWN = 3450;
export const JUMP_CUT = 0.42;
export const LAUNCH_V = 1050;
export const LAUNCH_G = 1800;
export const FLOAT_G = 1150;
export const DIVE_V = 1250;
export const COYOTE = 0.1;
export const BUFFER = 0.13;

/** 11:48 PM to 6:00 AM. */
export const NIGHT_START = 23 * 60 + 48;
export const NIGHT_MIN = 372;
export const CLOCK_RATE = 2.8;
export const REEL_RATE = 4;
export const ACTS = [0, 124, 248] as const;
export const SLEEPER_AT = [42, 158, 268] as const;
export const SLEEP_MIN = 75;
export const SLEEP_LATEST = 346;
export const SLEEP_SECONDS = 3.6;
export const WAKE_AT = 2.3;
export const FATIGUE_SECONDS = 44;
/** When the Dispatcher is asked, well before each answer is needed. */
export const ADAPT_AT = 104;
export const NOTE_AT = 330;
/** What each place does to you. City: pings. Bridge: wind under your launches. Coast: quiet phones, short fuses. */
export const PINGS_BY_ACT = [1, 0.85, 0.55] as const;
export const WIND_BY_ACT = [1, 0.84, 1] as const;
export const SLACK_BY_ACT = [1, 1, 0.82] as const;

export const CAR_GAP = 8;
export const ENGINE_W = 184;
export const CARS: Record<Kind | 'sleeper', { n: number; w: number }> = {
  quick: { n: 3, w: 204 },
  local: { n: 4, w: 224 },
  long: { n: 6, w: 246 },
  sleeper: { n: 5, w: 262 },
};
/** Seconds of slack before each car uncouples, by urgency. */
export const SLACK = [0, 1.25, 0.8, 0.46] as const;
export const HATCH_REACH = 82;
/** Anything starting further ahead than this is off the right edge of the widest screen. */
export const IN_VIEW = 1300;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (t: number) => { const c = clamp(t); return c * c * (3 - 2 * c); };

/** Zero sleep costs you most of the night's work. */
export function restMultiplier(slept: number): number {
  const pts = [[0, 0.4], [75, 1], [150, 1.6], [225, 2]] as const;
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]!;
    const [x0, y0] = pts[i - 1]!;
    if (slept <= x1) return Math.round(lerp(y0, y1, clamp((slept - x0) / (x1 - x0))) * 100) / 100;
  }
  return 2;
}

export function clockText(minute: number): string {
  const m = Math.floor(NIGHT_START + minute) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
export const sleptText = (min: number): string => `${Math.floor(min / 60)}H${String(Math.round(min % 60)).padStart(2, '0')}`;
