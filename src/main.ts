import '@fontsource-variable/big-shoulders-display/wght';
import './ui/style.css';
import { fallbackPlan, parsePlate, tonightPlan } from '../shared/director.js';
import { hashString, makeRng } from '../shared/rng.js';
import type { NightPlan } from '../shared/schema.js';
import { Sound } from './audio/audio.js';
import type { Demo } from './demo/demo.js';
import { dispatchWithin, dispatcherIsLive, recorded, type Dispatch } from './dispatcher.js';
import { clearFlapCache } from './render/flap.js';
import { FONT, SCARVES } from './render/palette.js';
import { Renderer, type Stage } from './render/renderer.js';
import { Bot } from './sim/bot.js';
import * as T from './sim/tuning.js';
import { World, type GameEvent } from './sim/world.js';
import { asGuest, liveStreak, persist, record, save, today, type Mode } from './store.js';
import { Board } from './ui/board.js';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;

const sound = new Sound();
const view = new Renderer($<HTMLCanvasElement>('game'), calm);
const logo = new Board($<HTMLCanvasElement>('logo'), calm);
const board = new Board($<HTMLCanvasElement>('board'), calm);
const tally = new Board($<HTMLCanvasElement>('tally'), calm);
for (const b of [logo, board, tally]) b.onFlip = (n) => sound.flap(n);

let stage: Stage | 'plate' = 'title';
let mode: Mode = 'tonight';
let day = today();
let plate = '';
let live = false;
let paused = false;
let freeze = 0;
let night = 0;
let endedAt = 0;
let demo: Demo | null = null;
/** Demo mode has less time for the ending than a person does. */
let tempo = 1;
let world = attractWorld();
let bot: Bot | null = makeBot();

function attractWorld(): World {
  const seed = hashString(today());
  return new World(tonightPlan(seed), seed);
}
function makeBot(): Bot { return new Bot(world, { sleeps: false, upper: 0.55 }, makeRng(7)); }

/* ---------- screens ---------- */

function show(id: 'title' | 'plate' | 'paused' | 'ending' | null): void {
  for (const s of ['title', 'plate', 'paused', 'ending']) $(s).hidden = s !== id;
  $('pause').hidden = !(stage === 'play' && !paused);
}

function goTitle(): void {
  sound.birds = 0;
  stage = 'title';
  paused = false;
  world = attractWorld();
  bot = makeBot();
  view.begin(world, 'title');
  refreshTitle();
  show('title');
  logo.word('REDEYE');
}

function refreshTitle(): void {
  const parts = [`Tonight, ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`];
  if (save.today.day === today()) parts.push(`today ${save.today.best.toLocaleString()}`);
  if (save.best.tonight) parts.push(`best ${save.best.tonight.toLocaleString()}`);
  const s = liveStreak();
  if (s > 0) parts.push(`${s}-night streak`);
  $('record').textContent = parts.join('  /  ');
  $('scarves').replaceChildren(...SCARVES.map((sc) => {
    const has = save.scarves.includes(sc.id);
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--c', sc.color);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(save.scarf === sc.id));
    b.setAttribute('aria-disabled', String(!has));
    b.setAttribute('aria-label', has ? `${sc.name} scarf` : `Locked scarf: ${sc.hint}`);
    b.title = has ? sc.name : `Locked: ${sc.hint}`;
    b.onclick = () => {
      if (!has) { $('record').textContent = `${sc.name}: ${sc.hint}`; return; }
      save.scarf = sc.id;
      persist();
      sound.tap();
      refreshTitle();
    };
    return b;
  }));
}

function startNight(plan: NightPlan, seed: number, m: Mode): void {
  void sound.start();
  mode = m;
  day = today();
  night++;
  stage = 'play';
  paused = false;
  freeze = 0;
  bot = null;
  world = new World(plan, seed);
  held.clear();
  view.begin(world, 'play');
  sound.act = 0;
  sound.birds = 0;
  draft = null;
  show(null);
  (document.activeElement as HTMLElement | null)?.blur();
  view.say(plan.line);
  sound.whistle(false);
}

const startTonight = () => { plate = ''; const seed = hashString(today()); startNight(tonightPlan(seed), seed, 'tonight'); };
function again(): void {
  if (mode === 'yours' && lastYours) startNight(lastYours, hashString(plate) + night, 'yours');
  else startTonight();
}

function setPaused(p: boolean): void {
  if (stage !== 'play' || paused === p || demo) return;
  paused = p;
  if (p) { show('paused'); sound.suspend(); $('resume').focus({ preventScroll: true }); } else { show(null); sound.resume(); }
}

/* ---------- Your Night ---------- */

let lastYours: NightPlan | null = null;
let ready: NightPlan | null = null;
let plateTimer = 0;
let boardAt = 0;
let plateRun = 0;

function goPlate(): void {
  void sound.start();
  if (stage !== 'title') { world = attractWorld(); bot = makeBot(); view.begin(world, 'title'); }
  stage = 'plate';
  ready = null;
  show('plate');
  $('plate-line').textContent = '';
  $('dispatch').textContent = 'Send it to the Dispatcher';
  const box = $<HTMLTextAreaElement>('plate-text');
  board.departures(parsePlate(box.value));
  box.focus();
}

function type(el: HTMLElement, text: string): void {
  const run = String(Math.random());
  el.dataset.run = run;
  if (calm) { el.textContent = text; return; }
  let i = 0;
  const tick = () => {
    if (el.dataset.run !== run) return;
    el.textContent = text.slice(0, (i += 2));
    if (i < text.length) setTimeout(tick, 26);
  };
  tick();
}

$('plate-text').addEventListener('input', () => {
  // Your words start turning into trains while you're still typing them.
  ready = null;
  plateRun++;
  $('dispatch').textContent = 'Send it to the Dispatcher';
  clearTimeout(plateTimer);
  const show = () => { boardAt = performance.now(); board.departures(parsePlate($<HTMLTextAreaElement>('plate-text').value)); };
  // Wait for a pause, but not forever: a fast typist should see it happening too.
  if (performance.now() - boardAt > 480) show(); else plateTimer = window.setTimeout(show, 260);
});
$('plate-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $<HTMLFormElement>('plate-form').requestSubmit(); }
});
$('plate-form').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(plateTimer);
  if (ready) { lastYours = ready; startNight(ready, hashString(plate), 'yours'); return; }
  const text = $<HTMLTextAreaElement>('plate-text').value.trim();
  if (text.length < 2) { type($('plate-line'), 'Give me at least one thing.'); $('plate-text').focus(); return; }
  plate = text;
  const run = ++plateRun;
  // Playable at once; Gemini's version replaces it when it lands, even mid-run.
  const local = fallbackPlan({ mode: 'build', plate });
  ready = local;
  board.departures(local.trains);
  $('plate-line').textContent = 'Reading your list...';
  $('dispatch').textContent = 'Board now';
  void dispatchWithin({ mode: 'build', plate }, 13_000).then((d) => {
    if (run !== plateRun) return;
    if (stage === 'plate' || d.live) live = d.live;
    if (stage === 'plate') {
      ready = d.plan;
      board.departures(d.plan.trains);
      type($('plate-line'), d.plan.line);
      $('dispatch').textContent = 'Board the train';
    } else if (stage === 'play' && mode === 'yours' && d.live && world.act < 2) {
      lastYours = d.plan;
      world.setNight(d.plan);
      view.say(d.plan.line);
    }
  });
});

/* ---------- a night, as it happens ---------- */

function handle(e: GameEvent): void {
  if (demo?.keeps(e)) return;
  if (stage === 'title' || stage === 'plate') { if (e.type !== 'say' && e.type !== 'act') view.event(e, world, true); return; }
  view.event(e, world);
  switch (e.type) {
    case 'jump': sound.jump(); save.learned.jump++; if (world.stats.reelFalls) save.learned.climb++; break;
    case 'dive': sound.dive(); save.learned.dive++; break;
    case 'land': sound.land(e.hard); break;
    case 'car': sound.car(e.index + Math.min(3, world.combo)); break;
    case 'ship': sound.whistle(e.train.kind === 'long' || e.train.pinned, world.combo); if (!calm && !demo) freeze = 0.07; buzz(18); break;
    case 'trip': sound.trip(); buzz(45); break;
    case 'leap': sound.heartbeat(); break;
    case 'save': sound.save(); break;
    case 'detach': sound.detach(e.mine); break;
    case 'reel': sound.reel(); buzz(30); break;
    case 'near': sound.near(); break;
    case 'falling': sound.falling(e.first); break;
    case 'sleeperNear': sound.arriving(e.first); break;
    case 'board': sound.board(e.first); buzz(60); break;
    case 'sleeperMissed': if (e.more) view.say('That was the Sleeper. There is another one before morning.'); break;
    case 'sleep': sound.sleep(); save.learned.sleep++; break;
    case 'wake': sound.wake(); break;
    case 'act': sound.act = e.act; sound.flap(12); break;
    case 'needAdapt': adapt(); break;
    case 'needNote': draft = askNote(); break;
    case 'dawn': dawn(); break;
    default: break;
  }
}
const buzz = (ms: number) => { if (touch && !calm) navigator.vibrate?.(ms); };
const statsNow = () => structuredClone(world.stats);
const context = () => (mode === 'yours' ? { plate } : {});

/**
 * Asked at 1:32 AM, needed at 3:56. If Gemini is slow the local plan starts the last act,
 * and Gemini's still takes over when it lands, as long as there's enough night left to matter.
 */
function adapt(): void {
  const n = night;
  const w = world;
  const req = { mode: 'adapt' as const, stats: statsNow(), ...context() };
  void dispatchWithin(req, 26_000).then((d) => {
    if (n !== night || w.ended || !(d.live ? w.minute < 325 : w.act < 2 && !w.hasFinalAct)) return;
    live = d.live;
    w.setFinalAct(d.plan);
  });
}
function ensureFinalAct(): void {
  if (stage === 'play' && world.act === 1 && !world.hasFinalAct && world.minute > T.ACTS[2] - 1.5) {
    live = false;
    world.setFinalAct(fallbackPlan({ mode: 'adapt', stats: statsNow(), ...context() }));
  }
}

interface Note { slept: number; falls: number; answer: Promise<Dispatch> }
let draft: Note | null = null;

/** Asked at 5:18 AM, once nothing about the night's sleep can change. By dawn the note is already written. */
function askNote(): Note {
  const s = world.stats;
  return { slept: s.sleptMinutes, falls: Math.min(1, s.reelFalls), answer: dispatchWithin({ mode: 'note', stats: statsNow(), ...context() }, 24_000) };
}

function dawn(): void {
  sound.running = false;
  sound.dawn(world.stats.sleptMinutes > 0);
  sound.birds = world.stats.sleptMinutes ? 1 : 0.16;
  sound.act = 2;
  endedAt = performance.now();
  stage = 'end';
  $('pause').hidden = true;
  const w = world;
  const n = night;
  // A first fall into the feed in the last seconds makes the early note wrong, so ask again.
  const fresh = draft && draft.slept === w.stats.sleptMinutes && draft.falls === Math.min(1, w.stats.reelFalls);
  const { answer } = fresh ? draft! : askNote();
  setTimeout(() => { if (n === night && stage === 'end') ending(w, answer); }, calm ? 500 : 2500 * tempo);
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, calm ? 0 : ms * tempo));

function count(el: HTMLElement, from: number, to: number, ms: number, alive: () => boolean): Promise<void> {
  return new Promise((done) => {
    const start = performance.now();
    let last = -1;
    const tick = (): void => {
      if (!alive()) { done(); return; }
      const k = calm ? 1 : Math.min(1, (performance.now() - start) / (ms * tempo));
      el.textContent = (Math.round((from + (to - from) * (1 - (1 - k) ** 3)) / 10) * 10).toLocaleString();
      const beat = Math.floor(k * 12);
      if (beat !== last && k < 1) { last = beat; sound.tick(to > from ? k : 1 - k); }
      if (k < 1) requestAnimationFrame(tick); else done();
    };
    tick();
  });
}

function manifest(w: World): Node[] {
  const room = innerHeight < 520 || (innerWidth < 620 && innerHeight < 760) ? 4 : 7;
  const { shipped, half, chosen } = w.stats;
  const waited = [...new Set(chosen)].filter((l) => shipped.includes(l) || half.includes(l));
  const names = [...waited, ...[...half, ...shipped].filter((l) => !waited.includes(l)).reverse()];
  const out: Node[] = names.slice(0, room).map((l, i) => {
    const el = document.createElement('span');
    el.textContent = l;
    if (half.includes(l)) { el.className = 'half'; el.title = 'Half done'; }
    if (i < waited.length) { el.className = 'waited'; el.title = 'You slept, and it waited'; }
    return el;
  });
  if (names.length > room) { const more = document.createElement('i'); more.textContent = `and ${names.length - room} more`; out.push(more); }
  return out;
}

function ending(w: World, answer: Promise<Dispatch>): void {
  const s = w.stats;
  const n = night;
  const alive = () => n === night && stage === 'end';
  const out = record(mode, w.finalScore, s.chosen.length, s.reelFalls, day);
  tally.el.setAttribute('aria-label', `${s.shipped.length} trains shipped, ${s.half.length} half done, ${s.letGo} let go, slept ${T.sleptText(s.sleptMinutes)}`);
  const strong = document.createElement('strong');
  strong.textContent = '0';
  const sum = document.createElement('span');
  $('sum').replaceChildren(strong, sum);
  $('manifest').replaceChildren(...manifest(w));
  $('note').textContent = '';
  const bullets = (list: string[]) => $('because').replaceChildren(...list.map((b) => { const li = document.createElement('li'); li.textContent = b; return li; }));
  bullets(w.becauses);
  const prize = SCARVES.find((sc) => sc.id === out.unlocked.at(-1));
  $('unlock').hidden = !prize || !!demo;
  if (prize && !demo) { $('unlock').textContent = `New scarf: ${prize.name}`; $('unlock').style.setProperty('--c', prize.color); save.scarf = prize.id; persist(); }
  const foot = (by: string) => { $('streak').textContent = demo ? by : [mode === 'tonight' ? `${out.streak}-night streak` : `best ${save.best.yours.toLocaleString()}`, by].filter(Boolean).join('  /  '); };
  foot('');
  $('share').textContent = 'Copy result';
  const panel = $('ending');
  panel.dataset.step = '0';
  show('ending');
  tally.tally([['SHIPPED', String(s.shipped.length)], ['HALF DONE', String(s.half.length)], ['LET GO', String(s.letGo)], ['SLEPT', T.sleptText(s.sleptMinutes)]]);
  $('again').focus({ preventScroll: true });

  // The night's work first. Then what sleep did to it. Then what it meant.
  const shown = (async () => {
    await wait(1500);
    if (!alive()) return;
    panel.dataset.step = '1';
    await count(strong, 0, w.score, 750, alive);
    await wait(420);
    if (!alive()) return;
    const rest = document.createElement('b');
    rest.className = w.rest >= 1 ? 'rest' : 'rest tired';
    rest.textContent = `x${w.rest} for ${s.sleptMinutes ? 'sleeping' : 'no sleep'}`;
    sum.replaceChildren(` = ${(Math.round(w.score / 10) * 10).toLocaleString()} `, rest);
    sound.stamp(w.rest >= 1);
    await count(strong, w.score, w.finalScore, 700, alive);
    strong.textContent = w.finalScore.toLocaleString();
    if (out.best && alive() && !demo) sum.append('  New best');
    await wait(250);
    if (alive()) panel.dataset.step = '2';
  })();

  let wrote = false;
  const write = (d: Dispatch, by: string) => {
    live = d.live;
    type($('note'), d.plan.line);
    bullets([...w.becauses, d.plan.because]);
    foot(by);
  };
  void Promise.all([answer, shown]).then(([d]) => {
    if (!alive()) return;
    if (d.live || !wrote) write(d, d.live ? `note by ${d.reason}` : byLocal(d.reason));
    wrote = true;
  });
  // If Gemini is still thinking, say so. Only then stand in for it, and give the page back if it answers.
  void shown.then(() => wait(700)).then(() => { if (alive() && !wrote) $('note').textContent = 'The Dispatcher is still writing...'; });
  void shown.then(() => new Promise((r) => setTimeout(r, 7000))).then(() => {
    if (!alive() || wrote) return;
    wrote = true;
    write({ plan: fallbackPlan({ mode: 'note', stats: statsNow(), ...context() }), live: false, reason: 'slow' }, byLocal('slow'));
  });
}
const byLocal = (reason: string) => (/static_host|no_key/.test(reason) ? 'note by the local dispatcher' : 'note by the local dispatcher, Gemini was busy');

function shareText(): string {
  const s = world.stats;
  const strip = world.marks.map((m) => ({ ship: '🟧', sleep: '🟦', reel: '🟪' })[m]).slice(0, 40).join('');
  return `REDEYE ${mode === 'tonight' ? day : 'my own night'}\n${strip}\nshipped ${s.shipped.length}, half did ${s.half.length}, let go of ${s.letGo}, slept ${T.sleptText(s.sleptMinutes).toLowerCase()}\n${world.finalScore.toLocaleString()}\n${location.origin}${location.pathname}`;
}

/* ---------- prompts: said once or twice, in the place they matter ---------- */

const KEYS = touch
  ? { jump: 'TAP RIGHT SIDE', up: 'HOLD RIGHT: FLOAT', down: 'TAP LEFT: DIVE' }
  : { jump: 'SPACE', up: 'HOLD SPACE: FLOAT', down: 'DOWN: DIVE' };

function prompt(): string | null {
  if (stage !== 'play' || world.sleeping || world.ended) return null;
  const l = save.learned;
  const w = world;
  const on = w.on;
  if (w.onReel) return l.climb < 3 ? (touch ? 'hold right side to climb out' : 'hold SPACE to climb out') : null;
  if (on?.kind === 'sleeper' && l.sleep < 2) return touch ? 'tap left side on a hatch to sleep' : 'press DOWN on a hatch to sleep';
  // The first ping has its own sign. After that, only remind someone who needs it.
  if (on && on.kind !== 'sleeper' && on.id !== 1 && (l.jump < 3 || w.stats.trips > 1) && w.stats.shipped.length + w.stats.half.length < 5) {
    const reach = w.runSpeed * 0.62;
    if (on.cars.some((c) => c.hazards.some((h) => !h.hit && c.x + h.at > 0 && c.x + h.at < reach))) return touch ? 'tap right side to jump' : 'SPACE to jump';
  }
  return null;
}

/* ---------- input ---------- */

const held = new Set<string>();
const JUMP = new Set(['Space', 'ArrowUp', 'KeyW', 'KeyK']);
const DIVE = new Set(['ArrowDown', 'KeyS', 'KeyJ']);
const press = (id: string) => { held.add(id); world.input.jump = true; };

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const typing = e.target instanceof HTMLTextAreaElement;
  if (e.code === 'Escape') { if (stage === 'plate') goTitle(); else setPaused(!paused); return; }
  if (typing) return;
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (e.code === 'KeyP') { setPaused(!paused); return; }
  const onButton = e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter');
  if (stage === 'play' && !paused) {
    if (JUMP.has(e.code)) { e.preventDefault(); if (!e.repeat) press(e.code); }
    else if (DIVE.has(e.code)) { e.preventDefault(); if (!e.repeat) world.input.dive = true; }
    else if (e.code === 'KeyR') again();
    return;
  }
  if (e.repeat) { if (JUMP.has(e.code)) e.preventDefault(); return; }
  if (stage === 'title' && (e.code === 'Space' || e.code === 'Enter') && !onButton) { e.preventDefault(); startTonight(); }
  if (stage === 'end' && (e.code === 'KeyR' || e.code === 'Space')) {
    // Late jumps shouldn't skip the morning.
    if (performance.now() - endedAt < 3000) { e.preventDefault(); return; }
    if (!onButton) { e.preventDefault(); again(); }
  }
});
addEventListener('keyup', (e) => held.delete(e.code));

const surface = $('game');
surface.addEventListener('pointerdown', (e) => {
  if (stage !== 'play' || paused) return;
  e.preventDefault();
  if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) world.input.dive = true;
  else if (e.button === 2) world.input.dive = true;
  else press(`p${e.pointerId}`);
});
for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, (e) => held.delete(`p${e.pointerId}`));
surface.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { held.clear(); setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPaused(true); });

function toggleMute(): void {
  save.muted = !save.muted;
  persist();
  sound.setMuted(save.muted);
  $('mute').setAttribute('aria-pressed', String(save.muted));
}

$('play').onclick = startTonight;
$('yours').onclick = goPlate;
$('plate-back').onclick = goTitle;
$('mute').onclick = toggleMute;
$('pause').onclick = () => setPaused(true);
$('resume').onclick = () => setPaused(false);
$('restart').onclick = () => { sound.resume(); again(); };
$('quit').onclick = () => { sound.resume(); sound.running = false; goTitle(); };
$('again').onclick = () => { if (performance.now() - endedAt > 2200) again(); };
$('end-yours').onclick = goPlate;
$('share').onclick = async () => {
  try { await navigator.clipboard.writeText(shareText()); $('share').textContent = 'Copied'; } catch { $('share').textContent = 'Copy blocked'; }
};
for (const id of ['controls', 'controls-2']) {
  $(id).innerHTML = touch
    ? '<b>Right side</b> jumps, hold for higher. <b>Left side</b> dives.'
    : '<b>Space</b> jumps, hold for higher. <b>Down</b> dives. <b>P</b> pauses.';
}
let resizing = 0;
addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(() => { view.resize(); for (const b of [logo, board, tally]) b.redraw(); }); });

/* ---------- loop ---------- */

let last = performance.now();
let bank = 0;
let qa: Bot | null = null;

function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(demo ? 0.25 : 0.1, (now - last) / 1000);
  last = now;
  advance(dt);
}

function advance(dt: number): void {
  if (!paused) {
    if (freeze > 0) freeze -= dt;
    else {
      // The demo has to keep up with its narration, so it never drops time.
      bank += demo ? dt : Math.min(dt, 0.06);
      while (bank >= T.DT) {
        bank -= T.DT;
        demo?.step(T.DT);
        if (bot) { bot.update(T.DT); world.minute = 20; world.fatigue = 0; } else if (qa && stage === 'play') qa.update(T.DT); else if (!demo) world.input.held = held.size > 0;
        world.step(T.DT);
        ensureFinalAct();
        if (world.events.length) for (const e of world.events.splice(0)) handle(e);
      }
    }
  }
  const playing = stage === 'play';
  sound.running = playing && !paused;
  sound.onReel = playing && world.onReel;
  sound.reelTime = world.onReel ? sound.reelTime + dt : 0;
  sound.energy = world.combo;
  sound.tired = playing ? world.fatigue : 0;
  sound.airborne = playing && !world.grounded;
  sound.hush = playing && world.on?.kind === 'sleeper' ? 1 : 0;
  sound.update((world.runSpeed / T.RUN_MIN) * world.pace * world.timeScale, world.minute > 262 ? Math.max(0, 1 - (world.minute - 262) / 60) : 1, world.sleeping && world.sleepT < T.WAKE_AT);
  view.render(world, {
    stage: stage === 'plate' ? 'title' : stage,
    dt, lead: paused || freeze > 0 ? 0 : bank * world.timeScale,
    scarf: SCARVES.find((s) => s.id === save.scarf) ?? SCARVES[0]!,
    prompt: demo ? null : prompt(), live, taped: !!demo, paused, touch,
    teach: stage === 'play' && night < 4 && save.learned.sleep < 4 ? KEYS : null,
    choice: stage === 'play' && save.learned.dive < 3 && world.marks.length < 5 ? KEYS : null,
  });
}

sound.muted = save.muted;
$('mute').setAttribute('aria-pressed', String(save.muted));
goTitle();
requestAnimationFrame(frame);
void dispatcherIsLive().then((l) => { live = l; });
void document.fonts.load(`800 40px ${FONT}`).then(() => { clearFlapCache(); for (const b of [logo, board, tally]) b.redraw(); view.resize(); });

if (new URLSearchParams(location.search).has('demo')) void startDemo();

/** ?demo=1 plays the video by itself. &voice=1 plays the narration with it, and &captions=1 shows the words. */
async function startDemo(): Promise<void> {
  asGuest();
  document.body.classList.add('demo');
  const cover = document.createElement('div');
  cover.id = 'cover';
  cover.innerHTML = '<p>Demo mode. Press Space to roll.</p>';
  const opener = document.createElement('div');
  opener.id = 'opener';
  opener.hidden = true;
  const strip = document.createElement('canvas');
  opener.append(strip);
  const card = document.createElement('div');
  card.id = 'card';
  card.hidden = true;
  const name = document.createElement('canvas');
  card.append(name, Object.assign(document.createElement('p'), { textContent: 'sleep is a move' }), Object.assign(document.createElement('b'), { textContent: 'redeye-gamma.vercel.app' }));
  document.body.append(opener, card, cover);
  const asked = new URLSearchParams(location.search);
  const flaps = new Board(strip, calm);
  flaps.onFlip = (n) => sound.flap(n);
  const big = new Board(name, calm);
  big.onFlip = (n) => sound.flap(n);
  const { captions, CUT, Demo, TAPE } = await import('./demo/demo.js');
  Object.assign(recorded, { model: TAPE.model, build: TAPE.build, adapt: TAPE.adapt, note: TAPE.note });
  const box = $<HTMLTextAreaElement>('plate-text');
  const film = new Demo({
    card(which) {
      card.hidden = !which;
      if (!which) return;
      show(null);
      card.className = which;
      big.word('      ');
      setTimeout(() => big.word('REDEYE'), which === 'open' ? 350 : 60);
    },
    voice: () => { if (voice) void voice.play(); },
    opening(word) {
      opener.hidden = word === null;
      if (word === null) { goTitle(); return; }
      show(null);
      const pad = Math.floor((11 - word.length) / 2);
      flaps.word((' '.repeat(pad) + word).padEnd(11));
    },
    night(w, sign) {
      stage = 'play';
      night++;
      bot = null;
      world = w;
      if (sign) view.begin(w, 'play'); else view.cut(w);
      sound.act = w.act;
      show(null);
    },
    event: (e) => handle(e),
    say: (line) => view.say(line),
    lamp: (on) => { live = on; },
    plate: goPlate,
    type(text) { box.value = text; box.dispatchEvent(new Event('input')); },
    send: () => $<HTMLFormElement>('plate-form').requestSubmit(),
  });
  demo = film;
  tempo = 0.45;
  goTitle();
  const voice = asked.has('voice') ? new Audio(new URL('../docs/narration.mp3', import.meta.url).href) : null;
  if (voice) { voice.preload = 'auto'; sound.level = 0.55; }
  if (asked.has('captions')) {
    const words = captions((await import('../docs/narration.srt?raw')).default);
    const line = document.createElement('p');
    line.id = 'captions';
    view.lift = 58;
    document.body.append(line);
    const tick = () => {
      const now = words.find((c) => film.t >= c.from && film.t < c.to);
      if (line.textContent !== (now?.text ?? '')) line.textContent = now?.text ?? '';
      line.hidden = !now;
      // The morning's panel is on the right, so the words move over for it.
      line.classList.toggle('aside', film.t > CUT.six - 0.3);
      requestAnimationFrame(tick);
    };
    tick();
  }
  let pressed = false;
  // Nothing you touch can spoil a take. R starts over, Escape leaves.
  const guard = (e: Event) => {
    if (e instanceof KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || /^F\d/.test(e.key)) return;
      if (e.code === 'KeyR') location.reload();
      if (e.code === 'Escape') location.search = '';
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (pressed || !(e.type === 'pointerdown' || (e instanceof KeyboardEvent && e.type === 'keydown' && e.code === 'Space'))) return;
    pressed = true;
    void sound.start();
    // Unlock the voice inside the click, then hold it for the first frame.
    if (voice) void voice.play().then(() => { if (film.t < 0) { voice.pause(); voice.currentTime = 0; } }).catch(() => {});
    cover.replaceChildren();
    setTimeout(() => { film.rolling = true; cover.remove(); }, 1000);
  };
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click'] as const) addEventListener(type, guard, { capture: true });
}

// Test hooks for scripts/shots.mjs: only in dev, or with ?qa in the address.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('qa')) {
  Object.assign(window, {
    redeye: {
      get world() { return world; },
      view,
      autoplay(sleeps: boolean, upper = 0.4) { qa = new Bot(world, { sleeps, upper }, makeRng(3)); },
      /** Run the sim without drawing until `until` is true. */
      skip(until: (w: World) => boolean, max = 200) {
        for (let t = 0; t < max && !until(world) && stage === 'play'; t += T.DT) {
          qa?.update(T.DT);
          world.step(T.DT);
          ensureFinalAct();
          for (const e of world.events.splice(0)) handle(e);
        }
        freeze = 0;
        view.settle(world);
      },
      tick(seconds: number) { for (let t = 0; t < seconds; t += 1 / 60) advance(1 / 60); },
      /** Milliseconds of main-thread work per drawn frame. */
      cost(n = 240) { const t = performance.now(); for (let i = 0; i < n; i++) advance(1 / 60); return (performance.now() - t) / n; },
      hold(p: boolean) { paused = p; },
      probe() { return view.probe(world); },
    },
  });
}
