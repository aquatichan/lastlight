/**
 * The Dispatcher contract. Gemini and the local fallback both return a NightPlan.
 * It says what matters and how urgent it is. It never contains positions:
 * the composer turns intent into track, so no plan can produce an impossible jump.
 */
export type Kind = 'quick' | 'local' | 'long';

export interface TrainSpec {
  label: string;
  kind: Kind;
  /** 1 relaxed, 3 due right now. Sets how soon the cars uncouple. */
  urgency: number;
  /** 1 to 5. What shipping it is worth. */
  stake: number;
}

export interface NightPlan {
  trains: TrainSpec[];
  reel_titles: string[];
  line: string;
  because: string;
}

export interface KindTally { shipped: number; abandoned: number; passed: number }

export interface NightStats {
  shipped: string[];
  abandoned: string[];
  letGo: number;
  trips: number;
  reelSeconds: number;
  reelFalls: number;
  sleptMinutes: number;
  chosen: string[];
  byKind: Record<Kind, KindTally>;
  score: number;
}

export type DispatchRequest =
  | { mode: 'build'; plate: string }
  | { mode: 'adapt'; stats: NightStats; plate?: string }
  | { mode: 'note'; stats: NightStats; plate?: string };

export const LIMITS = { label: 16, title: 34, line: 90, note: 170, because: 90, plate: 280, trains: 16 } as const;
const KINDS: readonly Kind[] = ['quick', 'local', 'long'];

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Cut on a word boundary when that keeps most of the text. */
export function clip(text: string, max: number, keep = max * 0.5): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max + 1);
  const space = cut.lastIndexOf(' ');
  return (space >= keep ? cut.slice(0, space) : text.slice(0, max)).replace(/[\s,;:\-/&+]+$/, '');
}

export function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const plain = value
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s*[\u2013\u2014]\s*/g, ', ')
    .replace(/[^\p{L}\p{N}\p{M} .,:;!?'"&+#/%$()\-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clip(plain, max);
}

export function cleanLabel(value: unknown): string {
  const plain = cleanText(value, 80).toUpperCase().replace(/[.,;:!"()]+/g, ' ').replace(/\s+/g, ' ').trim();
  return clip(plain, LIMITS.label, 4);
}

const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;

/** Returns a safe plan, or null when the reply isn't usable. */
export function validatePlan(raw: unknown, mode: DispatchRequest['mode']): NightPlan | null {
  if (!isObject(raw)) return null;
  const trains: TrainSpec[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.trains)) {
    for (const t of raw.trains) {
      if (!isObject(t) || trains.length >= LIMITS.trains) continue;
      const label = cleanLabel(t.label);
      // Sleep is the Sleeper's job. As a train it would be one more thing to chase.
      if (label.length < 2 || seen.has(label) || /^(GO TO |GET SOME )?(SLEEP|BED|NAP|BEDTIME)$/.test(label)) continue;
      seen.add(label);
      trains.push({
        label,
        kind: KINDS.includes(t.kind as Kind) ? (t.kind as Kind) : 'local',
        urgency: int(t.urgency, 1, 3, 2),
        stake: int(t.stake, 1, 5, 2),
      });
    }
  }
  // A title cut off mid-phrase looks broken, so use the ones that fit and clip only if there are too few.
  const titles = (Array.isArray(raw.reel_titles) ? raw.reel_titles : []).map((t) => cleanText(t, 200).toLowerCase()).filter((t) => t.length > 2);
  const whole = titles.filter((t) => t.length <= LIMITS.title);
  const reel_titles = (whole.length >= 3 ? whole : titles.map((t) => clip(t, LIMITS.title))).slice(0, 8);
  const line = cleanText(raw.line, mode === 'note' ? LIMITS.note : LIMITS.line);
  const because = cleanText(raw.because, LIMITS.because);
  if (!line || !because) return null;
  if (mode !== 'note' && (trains.length < 5 || reel_titles.length < 2)) return null;
  return { trains, reel_titles, line, because };
}

const count = (v: unknown): number => int(v, 0, 100000, 0);
const labels = (v: unknown): string[] => (Array.isArray(v) ? v.map(cleanLabel).filter(Boolean).slice(-14) : []);

export function parseRequest(raw: unknown): DispatchRequest | null {
  if (!isObject(raw)) return null;
  const plate = cleanText(raw.plate, LIMITS.plate);
  if (raw.mode === 'build') return plate.length >= 2 ? { mode: 'build', plate } : null;
  if ((raw.mode !== 'adapt' && raw.mode !== 'note') || !isObject(raw.stats)) return null;
  const s = raw.stats;
  const by = isObject(s.byKind) ? s.byKind : {};
  const tally = (k: Kind): KindTally => {
    const t = isObject(by[k]) ? by[k] : {};
    return { shipped: count(t.shipped), abandoned: count(t.abandoned), passed: count(t.passed) };
  };
  return {
    mode: raw.mode,
    ...(plate ? { plate } : {}),
    stats: {
      shipped: labels(s.shipped), abandoned: labels(s.abandoned), chosen: labels(s.chosen),
      letGo: count(s.letGo), trips: count(s.trips), reelSeconds: count(s.reelSeconds), reelFalls: count(s.reelFalls),
      sleptMinutes: count(s.sleptMinutes), score: count(s.score),
      byKind: { quick: tally('quick'), local: tally('local'), long: tally('long') },
    },
  };
}
