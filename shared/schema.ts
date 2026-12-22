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

export interface KindTally { shipped: number; half: number; abandoned: number; passed: number }

export interface NightStats {
  /** Ridden from the tail to the engine without a stumble. */
  shipped: string[];
  /** Taken to the engine, but joined partway or interrupted by a notification. */
  half: string[];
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

export const LIMITS = { label: 16, title: 48, line: 90, note: 170, because: 90, plate: 280, trains: 16 } as const;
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
  let label = plain;
  // Lose the small words before losing the end of the name.
  if (label.length > LIMITS.label) label = label.replace(/ (?:THE|A|AN|MY|OF|SOME|ABOUT|WITH|FOR|TO)(?= )/g, '');
  label = clip(label, LIMITS.label, 4);
  for (let i = 0; i < 3; i++) label = label.replace(/ (?:THE|A|AN|MY|OF|TO|FOR|WITH|AND|OR|ON|IN|AT|ABOUT|ME|DE|LA|&)$/, '');
  return label;
}

const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;

/** Sleep is the Sleeper's job. As a train it would be one more thing to chase. */
export const isSleep = (label: string): boolean =>
  /^(?:(?:GO|GET|GETTING|TRY|NEED|ACTUALLY|CATCH UP|FINALLY)\b ?)*(?:TO |ON |SOME |MORE |ENOUGH |A |FOR )*(?:SLEEP|SLEEPING|BED|BEDTIME|NAP|SHUT EYE)(?: (?:MORE|EARLY|EARLIER|NOW|IN|WELL|SOON|SOME|TIGHT|BETTER|TIME|SCHEDULE|AT .*|BY .*|BEFORE .*|\d.*))?$/i.test(label.trim());

/** "robotics parts that fit in your" was cut off. "robotics parts that fit" wasn't. */
const undangle = (title: string): string => {
  let t = title;
  for (let i = 0; i < 4; i++) t = t.replace(/ (?:the|a|an|in|on|at|of|off|to|for|with|and|or|but|than|your|my|that|is|from|by|you|how|when|one)$/, '');
  return t;
};

/** What goes over the loudspeaker is a sentence, even when the model forgets. */
const announce = (line: string): string => line
  .replace(/\bi\b(?=\s|'|$)/g, 'I')
  .replace(/(^|[.!?] )(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase())
  .replace(/([\p{L}\p{N}])$/u, '$1.');

/** Models like to answer "sleep: 1h15". Said out loud, that's a printout. */
const spoken = (because: string): string => because.replace(/[.\s]+$/, '').replace(/^(?:because|reason|evidence)\s*[:,]\s*/i, '').replace(/^([a-z][a-z ]{2,24}):\s+(.+)$/i, (_, key: string, value: string) =>
  /^sleep|^slept/i.test(key) ? (/none|zero|^0/i.test(value) ? 'you had no sleep' : `you slept ${value.replace(/^you slept /i, '')}`) : `${key}, ${value}`);

/** Returns a safe plan, or null when the reply isn't usable. */
export function validatePlan(raw: unknown, mode: DispatchRequest['mode']): NightPlan | null {
  if (!isObject(raw)) return null;
  const trains: TrainSpec[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.trains)) {
    for (const t of raw.trains) {
      if (!isObject(t) || trains.length >= LIMITS.trains) continue;
      const label = cleanLabel(t.label);
      if (label.length < 2 || seen.has(label) || isSleep(label)) continue;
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
  const reel_titles = (whole.length >= 3 ? whole : titles.map((t) => (t.length > LIMITS.title ? undangle(clip(t, LIMITS.title)) : t))).slice(0, 8);
  const line = announce(cleanText(raw.line, mode === 'note' ? LIMITS.note : LIMITS.line));
  const because = spoken(cleanText(raw.because, LIMITS.because));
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
    return { shipped: count(t.shipped), half: count(t.half), abandoned: count(t.abandoned), passed: count(t.passed) };
  };
  return {
    mode: raw.mode,
    ...(plate ? { plate } : {}),
    stats: {
      shipped: labels(s.shipped), half: labels(s.half), abandoned: labels(s.abandoned), chosen: labels(s.chosen),
      letGo: count(s.letGo), trips: count(s.trips), reelSeconds: count(s.reelSeconds), reelFalls: count(s.reelFalls),
      sleptMinutes: count(s.sleptMinutes), score: count(s.score),
      byKind: { quick: tally('quick'), local: tally('local'), long: tally('long') },
    },
  };
}
