import { cleanLabel, clip, LIMITS, type DispatchRequest, type Kind, type NightPlan, type NightStats, type TrainSpec } from './schema.js';
import { hashString, makeRng, pick, shuffle } from './rng.js';

/** The fallback Dispatcher: plain rules, same schema, no network. */

const t = (label: string, kind: Kind, urgency: number, stake: number): TrainSpec => ({ label, kind, urgency, stake });

const TONIGHT: readonly TrainSpec[] = [
  t('HACKATHON', 'quick', 3, 4), t('COMMON APP', 'long', 3, 5), t('SCHOLARSHIP', 'long', 2, 5),
  t('INTERNSHIP', 'local', 2, 4), t('RESEARCH LAB', 'long', 1, 4), t('CREATOR FUND', 'local', 2, 3),
  t('ESSAY DRAFT 3', 'local', 3, 4), t('REC LETTER', 'quick', 3, 4), t('DEMO VIDEO', 'quick', 3, 3),
  t('PROBLEM SET', 'local', 2, 2), t('SUMMER PROGRAM', 'long', 2, 4), t('FAFSA', 'local', 2, 4),
  t('CLUB PITCH', 'quick', 1, 2), t('FELLOWSHIP', 'long', 1, 5), t('PORTFOLIO', 'local', 1, 3),
  t('COLD EMAIL', 'quick', 1, 3), t('GRANT FORM', 'local', 3, 3), t('LAB REPORT', 'local', 3, 2),
  t('EARLY ACTION', 'long', 3, 5), t('INTERVIEW PREP', 'local', 2, 4), t('BETA ACCESS', 'quick', 2, 1),
  t('CALC FINAL', 'long', 3, 4), t('DISCORD PING', 'quick', 3, 1), t('OPEN SOURCE PR', 'quick', 1, 3),
  t('ESSAY CONTEST', 'local', 2, 3), t('WAITLIST FORM', 'quick', 2, 2), t('STARTUP APP', 'long', 2, 4),
  t('RESUME V9', 'local', 1, 2),
];

const REELS: readonly string[] = [
  'day in my life at 4am', 'he got into all 8', 'one more then sleep', 'hackathons you just missed',
  'sleep is for people without goals', 'pov: you applied early', 'rating your deadlines',
  '17 and already funded', 'wait for the ending', 'part 9 of 40', 'the habit that fixed me', 'you will not believe the drop',
];

const OPENERS: readonly string[] = [
  'Every one of these leaves tonight. You are one person.',
  'Full board tonight. You were never meant to catch it all.',
  'Doors closing on most of these. Pick well.',
];

export function tonightPlan(seed: number): NightPlan {
  const rng = makeRng(seed);
  const trains = shuffle(rng, TONIGHT);
  // Open on something short so the first ride teaches the whole loop.
  const first = trains.findIndex((s) => s.kind === 'quick' && s.stake >= 3);
  trains.unshift(...trains.splice(first, 1));
  return {
    trains,
    reel_titles: shuffle(rng, REELS).slice(0, 7),
    line: pick(rng, OPENERS),
    because: `${trains.length} openings on the board, one of you`,
  };
}

const FILLER = /^(?:and|also|then|plus|i|i'm|im|i've|we|have|has|need|got|gotta|should|must|want|to|do|my|the|a|an|finish|some|still|really|probably|working|on|about|worry|worried|there's|is|are|due|for)\s+/i;
const TRAILER = /\s+(?:due|by|on|at|before|for|is|are|that|which|because|and|to|the|my|a|in|this|next)$/i;
const WHEN = /\b(?:due\s+)?(?:by\s+|on\s+|at\s+|this\s+|next\s+)?(?:tonight|tomorrow|today|midnight|asap|(?:mon|tues|wednes|thurs|fri|satur|sun)day|weekend|week|month|\d{1,2}(?::\d{2})?\s?(?:am|pm)|11:59)\b/gi;
const HOT = /tonight|today|midnight|11:59|asap|overdue|late|now|\d\s?(?:am|pm)|tomorrow|morning/i;
const WARM = /week|(?:mon|tues|wednes|thurs|fri|satur|sun)day|soon/i;
const BIG = /application|\bapps?\b|college|scholar|thesis|project|exam|final|midterm|essay|paper|report|taxes|move|moving|wedding|launch|research|presentation|visa|portfolio/i;
const SMALL = /\bcall\b|email|text|call|reply|form|dishes|laundry|book|pay|bill|sign|rsvp|message|send|buy|groceries|trash/i;
const HEAVY = /application|college|scholar|thesis|exam|final|rent|job|interview|visa|taxes|mom|dad|doctor|health|kid|launch|wedding/i;
const CRISIS = /suicid|kill myself|end my life|want to die|self.?harm|hurt myself/i;

const STEPS: Record<Kind, readonly string[]> = {
  quick: [],
  local: ['START', 'FINISH'],
  long: ['OUTLINE', 'DRAFT', 'SUBMIT'],
};
/** "FINISH LAUNDRY" works, "DRAFT CALL MOM" doesn't. */
const STARTS_WITH_VERB = /^(?:call|text|email|send|reply|buy|pay|book|sign|clean|cook|study|write|read|fix|go|do|make|get|pick|return|apply|move|find|learn|practice|submit|start|finish|build|plan|prep|wash|take|ask|tell|meet|see|sleep)\b/i;
const EVERYONE: readonly TrainSpec[] = [
  t('UNREAD EMAIL', 'quick', 2, 1), t('GROUP CHAT', 'quick', 3, 1), t('CALL HOME', 'quick', 1, 4),
  t('LAUNDRY', 'local', 1, 1), t('THAT ONE FORM', 'quick', 3, 2), t('SIDE PROJECT', 'long', 1, 3), t('INBOX ZERO', 'local', 1, 1),
];

const crisisPlan = (): NightPlan => ({
  trains: [t('CALL A FRIEND', 'quick', 1, 5), t('DRINK WATER', 'quick', 1, 3), t('TEXT 988', 'quick', 1, 5), t('SIT WITH SOMEONE', 'local', 1, 5), t('REST', 'local', 1, 5), t('MORNING', 'local', 1, 5)],
  reel_titles: ['rain on a train window', 'ten quiet minutes'],
  line: 'That one is bigger than a train. In the US you can call or text 988, any hour.',
  because: 'what you wrote matters more than a score',
});

export function parsePlate(plate: string): TrainSpec[] {
  const out: TrainSpec[] = [];
  const seen = new Set<string>();
  for (const chunk of plate.split(/[,;\n]+|\.\s+|\s+(?:and|plus|then|also)\s+/i)) {
    let core = chunk.replace(WHEN, ' ').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 8 && FILLER.test(core); i++) core = core.replace(FILLER, '');
    for (let i = 0; i < 4 && TRAILER.test(core); i++) core = core.replace(TRAILER, '');
    const label = cleanLabel(core);
    if (label.length < 2 || seen.has(label)) continue;
    seen.add(label);
    const kind: Kind = BIG.test(chunk) ? 'long' : SMALL.test(chunk) ? 'quick' : 'local';
    out.push(t(label, kind, HOT.test(chunk) ? 3 : WARM.test(chunk) ? 2 : 1, HEAVY.test(chunk) ? 5 : kind === 'long' ? 4 : kind === 'quick' ? 2 : 3));
    if (out.length >= 8) break;
  }
  return out;
}

function buildPlan(plate: string): NightPlan {
  if (CRISIS.test(plate)) return crisisPlan();
  const rng = makeRng(hashString(plate.toLowerCase()));
  const own = parsePlate(plate);
  const trains = [...own];
  const add = (s: TrainSpec) => { if (trains.length < 14 && !trains.some((o) => o.label === s.label)) trains.push(s); };
  for (let i = 0; i < 3; i++) {
    for (const s of own) {
      if (!STEPS[s.kind][i] || STARTS_WITH_VERB.test(s.label)) continue;
      const label = `${STEPS[s.kind][i]!} ${s.label}`;
      if (label.length <= LIMITS.label) add({ ...s, label, urgency: Math.min(3, s.urgency + (i === 2 ? 1 : 0)), stake: Math.max(1, s.stake - 1) });
    }
  }
  for (const s of shuffle(rng, EVERYONE)) if (trains.length < 10) add(s);
  const lead = own[0]?.label.toLowerCase() ?? 'everything';
  const due = own.filter((s) => s.urgency === 3).length;
  return {
    trains,
    reel_titles: [clip(`${lead} but make it aesthetic`, LIMITS.title), clip(`how i finished ${lead} in 1 day`, LIMITS.title), ...shuffle(rng, REELS).slice(0, 5)],
    line: due > 0 ? `${due} of these can't wait for morning. The rest can.` : `Nothing here is due tonight. It only feels that way.`,
    because: `you listed ${own.length} ${own.length === 1 ? 'thing' : 'things'}, ${due} due by tomorrow`,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function adaptPlan(s: NightStats, plate?: string): NightPlan {
  const rng = makeRng(hashString(JSON.stringify([s.shipped, s.abandoned, s.letGo, plate ?? ''])));
  const done = new Set(s.shipped);
  const base = (plate && !CRISIS.test(plate) ? buildPlan(plate).trains : plate ? crisisPlan().trains : shuffle(rng, TONIGHT)).filter((x) => !done.has(x.label));
  // Whatever you walked away from comes round again before morning.
  const again = s.abandoned.filter((l) => !done.has(l)).slice(-3).map((label): TrainSpec => t(label, 'local', 2, 5));
  let trains = [...again, ...base.filter((b) => !again.some((a) => a.label === b.label))];
  let reel_titles = shuffle(rng, REELS).slice(0, 6);
  let line: string;
  let because: string;
  if (s.reelSeconds >= 6) {
    line = 'The feed knows your name now. It will ask for you again.';
    because = `${Math.round(s.reelSeconds)} seconds on the Reel train`;
    reel_titles = ['you were just here', 'picked for you', 'the last one, we promise', ...reel_titles.slice(0, 4)];
  } else if (s.byKind.long.abandoned >= 1) {
    line = 'You keep stepping off the long ones. I cut them shorter.';
    because = `left ${plural(s.byKind.long.abandoned, 'long train')} before the engine`;
    trains = trains.map((x) => (x.kind === 'long' ? { ...x, kind: 'local' } : x));
  } else if (s.sleptMinutes === 0) {
    line = "You haven't closed your eyes since midnight. Nothing out here is easier tired.";
    because = 'zero minutes slept by 4am';
    trains = trains.map((x) => ({ ...x, urgency: Math.max(1, x.urgency - 1) }));
  } else if (s.trips >= 3) {
    line = 'Every ping got a piece of you. Fewer, bigger trains now.';
    because = `${plural(s.trips, 'notification')} tripped you`;
    trains.sort((a, b) => b.stake - a.stake);
  } else {
    line = 'You can handle more than I thought. Last stretch, no slack.';
    because = `${s.shipped.length} shipped with ${plural(s.trips, 'stumble')}`;
    trains = trains.map((x) => ({ ...x, urgency: Math.min(3, x.urgency + 1) }));
  }
  while (trains.length < 6) trains.push(TONIGHT[trains.length]!);
  return { trains: trains.slice(0, LIMITS.trains), reel_titles, line, because };
}

function notePlan(s: NightStats, plate?: string): NightPlan {
  const hours = Math.floor(s.sleptMinutes / 60);
  const mins = s.sleptMinutes % 60;
  const slept = hours ? `${hours}h${mins ? String(mins).padStart(2, '0') : ''}` : `${mins} minutes`;
  const kept = s.chosen.at(-1);
  let line: string;
  if (plate && CRISIS.test(plate)) line = 'You made it to morning. Please tell someone how the night was. In the US, 988 answers calls and texts.';
  else if (s.sleptMinutes === 0) line = `You caught ${s.shipped.length} and slept through none of it. Tomorrow has to be done by the same person, on nothing.`;
  else if (kept) line = `You picked ${kept}, slept ${slept}, and it was still there. ${s.letGo} others left, and it's morning anyway.`;
  else line = `${s.shipped.length} shipped, ${slept} slept. The rest left without you and the sun came up.`;
  const because = s.reelSeconds >= 8 ? `the feed held you for ${Math.round(s.reelSeconds)} seconds`
    : s.sleptMinutes > 0 ? `chose ${plural(s.chosen.length, 'train')} and slept beside ${s.chosen.length === 1 ? 'it' : 'them'}`
    : `awake from 11:48 to 6:00`;
  return { trains: [], reel_titles: [], line: clip(line, LIMITS.note), because };
}

export function fallbackPlan(req: DispatchRequest): NightPlan {
  if (req.mode === 'build') return buildPlan(req.plate);
  return req.mode === 'adapt' ? adaptPlan(req.stats, req.plate) : notePlan(req.stats, req.plate);
}
