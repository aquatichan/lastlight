import { SCARVES } from './render/palette.js';

export type Mode = 'tonight' | 'yours';
interface Save {
  best: Record<Mode, number>;
  today: { day: string; best: number };
  streak: number;
  lastDay: string;
  scarves: string[];
  scarf: string;
  muted: boolean;
  learned: Record<'jump' | 'dive' | 'sleep' | 'climb', number>;
}
const KEY = 'redeye.v1';
const fresh = (): Save => ({
  best: { tonight: 0, yours: 0 }, today: { day: '', best: 0 }, streak: 0, lastDay: '', scarves: ['amber'], scarf: 'amber', muted: false,
  learned: { jump: 0, dive: 0, sleep: 0, climb: 0 },
});

function load(): Save {
  const base = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Save>;
    return { ...base, ...raw, best: { ...base.best, ...raw.best }, today: { ...base.today, ...raw.today }, learned: { ...base.learned, ...raw.learned } };
  } catch { return base; }
}
export const save: Save = load();
let guest = false;
/** Demo mode: a clean slate that has seen every hint, and leaves nobody's record behind. */
export function asGuest(): void {
  guest = true;
  Object.assign(save, fresh(), { learned: { jump: 9, dive: 9, sleep: 9, climb: 9 } });
}
export function persist(): void { if (guest) return; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private window: play on without saving */ } }

/** Tonight turns over at midnight UTC, so everyone in the world shares it. */
export const today = (d = new Date()): string => d.toISOString().slice(0, 10);
const dayBefore = (day: string) => today(new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000));
export const liveStreak = (): number => (save.lastDay === today() || save.lastDay === dayBefore(today()) ? save.streak : 0);

export interface Outcome { best: boolean; unlocked: string[]; streak: number }

export function record(mode: Mode, score: number, sleeps: number, falls: number, day: string): Outcome {
  const best = score > save.best[mode];
  if (best) save.best[mode] = score;
  if (mode === 'tonight') {
    if (save.today.day !== day) save.today = { day, best: 0 };
    save.today.best = Math.max(save.today.best, score);
    if (save.lastDay !== day) { save.streak = save.lastDay === dayBefore(day) ? save.streak + 1 : 1; save.lastDay = day; }
  }
  const earned: Record<string, boolean> = { paper: true, mint: sleeps >= 2, coral: falls === 0, gold: save.streak >= 3 };
  const unlocked = SCARVES.filter((s) => earned[s.id] && !save.scarves.includes(s.id)).map((s) => s.id);
  save.scarves.push(...unlocked);
  persist();
  return { best, unlocked, streak: save.streak };
}
