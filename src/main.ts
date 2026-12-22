import '@fontsource-variable/big-shoulders-display/wght';
import './ui/style.css';
import { fallbackPlan, parsePlate, tonightPlan } from '../shared/director.js';
import { hashString, makeRng } from '../shared/rng.js';
import type { NightPlan } from '../shared/schema.js';
import { Sound } from './audio/audio.js';
import { dispatch, dispatcherIsLive, type Dispatch } from './dispatcher.js';
import { clearFlapCache } from './render/flap.js';
import { FONT, SCARVES } from './render/palette.js';
import { Renderer, type Stage } from './render/renderer.js';
import { Bot } from './sim/bot.js';
import * as T from './sim/tuning.js';
import { World, type GameEvent } from './sim/world.js';
import { liveStreak, persist, record, save, today, type Mode } from './store.js';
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
  if (stage !== 'play' || paused === p) return;
  paused = p;
  if (p) { show('paused'); sound.suspend(); $('resume').focus({ preventScroll: true }); } else { show(null); sound.resume(); }
}

/* ---------- Your Night ---------- */

let lastYours: NightPlan | null = null;
let ready: NightPlan | null = null;
let plateTimer = 0;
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
  plateTimer = window.setTimeout(() => board.departures(parsePlate($<HTMLTextAreaElement>('plate-text').value)), 260);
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
  void dispatch({ mode: 'build', plate }).then((d) => {
    if (run !== plateRun) return;
    live = d.live;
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
  if (stage === 'title' || stage === 'plate') { if (e.type !== 'say' && e.type !== 'act') view.event(e, world, true); return; }
  view.event(e, world);
  switch (e.type) {
    case 'jump': sound.jump(); save.learned.jump++; if (world.stats.reelFalls) save.learned.climb++; break;
    case 'dive': sound.dive(); save.learned.dive++; break;
    case 'land': sound.land(e.hard); break;
    case 'car': sound.car(e.index + Math.min(3, world.combo)); break;
    case 'ship': sound.whistle(e.train.kind === 'long' || e.train.pinned); if (!calm) freeze = 0.07; buzz(18); break;
    case 'trip': sound.trip(); buzz(45); break;
    case 'leap': sound.heartbeat(); break;
    case 'save': sound.save(); break;
    case 'detach': sound.detach(e.mine); break;
    case 'reel': sound.reel(); buzz(30); break;
    case 'sleeperNear': sound.bell(); break;
    case 'sleep': sound.sleep(); save.learned.sleep++; break;
    case 'wake': sound.wake(); break;
    case 'act': sound.act = e.act; sound.flap(12); break;
    case 'needAdapt': adapt(); break;
    case 'dawn': dawn(); break;
    default: break;
  }
}
const buzz = (ms: number) => { if (touch && !calm) navigator.vibrate?.(ms); };
const statsNow = () => structuredClone(world.stats);
const context = () => (mode === 'yours' ? { plate } : {});

/** Asked at 1:52 AM, needed at 3:56. The world falls back by itself if nothing has come. */
function adapt(): void {
  const n = night;
  const w = world;
  const req = { mode: 'adapt' as const, stats: statsNow(), ...context() };
  void dispatch(req).then((d) => { if (n === night && !w.hasFinalAct && w.act < 2) { live = d.live; w.setFinalAct(d.plan); } });
}
function ensureFinalAct(): void {
  if (stage === 'play' && world.act === 1 && !world.hasFinalAct && world.minute > T.ACTS[2] - 1.5) {
    live = false;
    world.setFinalAct(fallbackPlan({ mode: 'adapt', stats: statsNow(), ...context() }));
  }
}

function dawn(): void {
  sound.running = false;
  sound.dawn();
  endedAt = performance.now();
  stage = 'end';
  $('pause').hidden = true;
  const w = world;
  const n = night;
  const req = { mode: 'note' as const, stats: statsNow(), ...context() };
  const local: Dispatch = { plan: fallbackPlan(req), live: false, reason: 'slow' };
  const answer = Promise.race([dispatch(req), new Promise<Dispatch>((r) => setTimeout(() => r(local), 5200))]);
  setTimeout(() => { if (n === night && stage === 'end') ending(w, answer); }, calm ? 500 : 1700);
}

function ending(w: World, answer: Promise<Dispatch>): void {
  const s = w.stats;
  const n = night;
  const out = record(mode, w.finalScore, s.chosen.length, s.reelFalls, day);
  tally.el.setAttribute('aria-label', `Shipped ${s.shipped.length}, slept ${T.sleptText(s.sleptMinutes)}, let go of ${s.letGo}`);
  const sum = $('sum');
  sum.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = w.finalScore.toLocaleString();
  const rest = document.createElement('span');
  rest.className = 'rest';
  rest.textContent = `x${w.rest} for ${s.sleptMinutes ? 'sleeping' : 'no sleep'}`;
  sum.append(strong, ` = ${w.score.toLocaleString()} `, rest, out.best ? '  New best' : '');
  $('note').textContent = '';
  $('because').replaceChildren();
  const bullets = (list: string[]) => $('because').replaceChildren(...list.map((b) => { const li = document.createElement('li'); li.textContent = b; return li; }));
  bullets(w.becauses);
  const prize = SCARVES.find((sc) => sc.id === out.unlocked.at(-1));
  $('unlock').hidden = !prize;
  if (prize) { $('unlock').textContent = `New scarf: ${prize.name}`; $('unlock').style.setProperty('--c', prize.color); save.scarf = prize.id; persist(); }
  const foot = (by: string) => { $('streak').textContent = [mode === 'tonight' ? `${out.streak}-night streak` : `best ${save.best.yours.toLocaleString()}`, by].filter(Boolean).join('  /  '); };
  foot('');
  $('share').textContent = 'Copy result';
  show('ending');
  tally.tally([['SHIPPED', String(s.shipped.length)], ['SLEPT', T.sleptText(s.sleptMinutes)], ['LET GO', String(s.letGo)]]);
  $('again').focus({ preventScroll: true });
  void answer.then((d) => {
    if (n !== night || stage !== 'end') return;
    live = d.live;
    type($('note'), d.plan.line);
    bullets([...w.becauses, d.plan.because]);
    foot(d.live ? `note by ${d.reason}` : 'note by the local dispatcher');
  });
}

function shareText(): string {
  const s = world.stats;
  const strip = world.marks.map((m) => ({ ship: '🟧', sleep: '🟦', reel: '🟪' })[m]).slice(0, 40).join('');
  return `REDEYE ${mode === 'tonight' ? day : 'my own night'}\n${strip}\nshipped ${s.shipped.length}, slept ${T.sleptText(s.sleptMinutes).toLowerCase()}, let go of ${s.letGo}\n${world.finalScore.toLocaleString()}\n${location.origin}${location.pathname}`;
}

/* ---------- prompts: said once or twice, in the place they matter ---------- */

function prompt(): string | null {
  if (stage !== 'play' || world.sleeping || world.ended) return null;
  const l = save.learned;
  const w = world;
  const on = w.on;
  if (w.onReel) return l.climb < 3 ? (touch ? 'hold right side to climb out' : 'hold SPACE to climb out') : null;
  if (on?.kind === 'sleeper' && !l.sleep) return touch ? 'tap left side on a hatch to sleep' : 'press DOWN on a hatch to sleep';
  if (on && on.kind !== 'sleeper') {
    const reach = w.runSpeed * 0.95;
    const near = on.cars.some((c) => c.hazards.some((h) => !h.hit && c.x + h.at > 0 && c.x + h.at < reach));
    if (near && l.jump < 4) return touch ? 'tap right side to jump' : 'SPACE to jump';
    if (w.time < 2.2 && l.jump < 4) return 'run to the engine to ship it';
  }
  if (w.launched && l.dive < 2 && w.stats.shipped.length < 6) return touch ? 'left side dives, hold right to float' : 'DOWN dives, hold SPACE to float';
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
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  advance(dt);
}

function advance(dt: number): void {
  if (!paused) {
    if (freeze > 0) freeze -= dt;
    else {
      bank += Math.min(dt, 0.06);
      while (bank >= T.DT) {
        bank -= T.DT;
        if (bot) { bot.update(T.DT); world.minute = 20; world.fatigue = 0; } else if (qa && stage === 'play') qa.update(T.DT); else world.input.held = held.size > 0;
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
  sound.update((world.runSpeed / T.RUN_MIN) * world.pace * world.timeScale, world.minute > 262 ? Math.max(0, 1 - (world.minute - 262) / 60) : 1, world.sleeping && world.sleepT < T.WAKE_AT);
  view.render(world, {
    stage: stage === 'plate' ? 'title' : stage,
    dt, lead: paused || freeze > 0 ? 0 : bank * world.timeScale,
    scarf: SCARVES.find((s) => s.id === save.scarf) ?? SCARVES[0]!,
    prompt: prompt(), live, paused, touch,
  });
}

sound.muted = save.muted;
$('mute').setAttribute('aria-pressed', String(save.muted));
goTitle();
requestAnimationFrame(frame);
void dispatcherIsLive().then((l) => { live = l; });
void document.fonts.load(`800 40px ${FONT}`).then(() => { clearFlapCache(); for (const b of [logo, board, tally]) b.redraw(); view.resize(); });

// Test hooks for scripts/shots.mjs: only in dev, or with ?qa in the address.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('qa')) {
  Object.assign(window, {
    redeye: {
      get world() { return world; },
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
    },
  });
}
