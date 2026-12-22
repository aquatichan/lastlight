import type { GameEvent, Train, World } from '../sim/world.js';
import * as T from '../sim/tuning.js';
import { C, font, rgba, type Scarf } from './palette.js';
import { clearFlapCache, drawFlaps, flapWidth } from './flap.js';
import { Scenery, skyAt, type View } from './scenery.js';
import { TrainArt, type TrainFrame } from './trains.js';
import { Runner, type Pose } from './runner.js';
import { Fx } from './fx.js';
import { bridgeBack, bridgeShade } from './bridge.js';

export type Stage = 'title' | 'play' | 'end';
export const PLACES = ['ROOFTOP LINE', 'HIGH BRIDGE', 'LAST COAST'] as const;

/** Said once, where it matters: a sign hung before the first ping, and two arrows in the first launches. */
export interface Keys { jump: string; up: string; down: string }
/** What the place does to you, under its name on the sign. */
const RULES = ['EVERY PHONE IN THE CITY IS AWAKE', 'THE WIND CARRIES YOU FURTHER', 'QUIET PHONES, SHORT FUSES'] as const;

export interface FrameOptions { touch: boolean; teach: Keys | null; choice: Keys | null; stage: Stage; dt: number; lead: number; scarf: Scarf; prompt: string | null; live: boolean; taped: boolean; paused: boolean }

const PINGS = ['someone is typing', '3 new likes', 'you were mentioned', 'last chance', 'seen 2:14 AM', 'new follower', 'reply all', 'only 4 spots left'];

export class Renderer {
  private g: CanvasRenderingContext2D;
  private scale = 1;
  private view: View = { w: 1280, h: 720, top: 0, bottom: 720 };
  private scenery!: Scenery;
  private art!: TrainArt;
  readonly runner = new Runner();
  readonly fx: Fx;
  private glow: HTMLCanvasElement;
  private vignette!: HTMLCanvasElement;
  private baseTop = 0;
  private shift = 0;
  /** Raises the picture to leave a strip under the feed for captions. */
  lift = 0;
  private rx = 340;
  private ground = 0;
  private time = 0;
  private pan = 0;
  private zoom = 1;
  private act = 0;
  private gate: { x: number; from: number; to: number } | null = null;
  private sign: { text: string; sub: string; t: number; blue?: boolean } | null = null;
  private hush = 0;
  private shut = 0;
  private teaching = false;
  private band: [number, number] = [0, 720];
  private frame: TrainFrame | null = null;
  private caption: { text: string; t: number } | null = null;
  private blink = 0;
  private blinkIn = 3;
  private lid = 0;
  private moon = { x: 900, y: 150, r: 48 };
  private rain = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: 0.4 + Math.random() * 0.6 }));
  private endT = 0;
  private scoreShown = 0;
  private slow = 0;
  private frames = 0;
  private cap = 2;

  constructor(private canvas: HTMLCanvasElement, private calm: boolean) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.fx = new Fx(calm);
    this.glow = document.createElement('canvas');
    this.glow.width = this.glow.height = 160;
    const g = this.glow.getContext('2d')!;
    const grad = g.createRadialGradient(80, 80, 0, 80, 80, 80);
    grad.addColorStop(0, 'rgba(255,214,150,.75)');
    grad.addColorStop(0.5, 'rgba(255,190,110,.16)');
    grad.addColorStop(1, 'rgba(255,180,90,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 160, 160);
    this.resize();
  }

  resize(): void {
    const cw = Math.max(1, window.innerWidth);
    const ch = Math.max(1, window.innerHeight);
    const aspect = cw / ch;
    let h: number = T.VIEW_H;
    let w = h * aspect;
    if (w < 680) { w = 680; h = w / aspect; }
    this.baseTop = -(h - T.VIEW_H) * 0.6;
    const top = this.baseTop + this.shift;
    this.view = { w, h, top, bottom: top + h };
    const dpr = Math.min(this.cap, window.devicePixelRatio || 1);
    const px = Math.min(dpr, Math.sqrt(3_000_000 / (cw * ch)));
    this.canvas.width = Math.round(cw * px);
    this.canvas.height = Math.round(ch * px);
    this.scale = this.canvas.width / w;
    const art = Math.max(1, Math.min(2.2, this.scale * 1.05));
    clearFlapCache();
    this.scenery = new Scenery(art);
    this.art = new TrainArt(art);
    this.rx = w * (w < 900 ? 0.24 : 0.27);
    this.vignette = document.createElement('canvas');
    this.vignette.width = 320;
    this.vignette.height = Math.round(320 / aspect);
    const vg = this.vignette.getContext('2d')!;
    const vh = this.vignette.height;
    const grad = vg.createRadialGradient(160, vh * 0.46, Math.min(160, vh) * 0.42, 160, vh * 0.5, Math.hypot(160, vh / 2));
    grad.addColorStop(0, 'rgba(5,6,15,0)');
    grad.addColorStop(1, 'rgba(5,6,15,.7)');
    vg.fillStyle = grad;
    vg.fillRect(0, 0, 320, vh);
  }

  begin(w: World, stage: Stage): void {
    this.fx.clear();
    this.act = w.act;
    this.gate = null;
    this.sign = stage === 'play' ? { text: PLACES[0], sub: RULES[0], t: -0.3 } : null;
    this.caption = null;
    this.endT = 0;
    this.lid = 0;
    this.hush = 0;
    this.shut = stage === 'play' ? 1 : 0;
    this.scoreShown = 0;
    if (stage === 'title' && this.view.w > 900) this.rx = this.view.w * 0.52;
    this.runner.reset(this.rx, w.y);
  }

  /** Cut into a night that's already going. Your eyes open on it. */
  cut(w: World): void {
    this.begin(w, 'play');
    this.settle(w);
    this.shut = this.calm ? 0 : 1;
    this.scoreShown = w.score;
  }

  /** Drop leftovers after the test hooks jump ahead in time. */
  settle(w: World): void {
    this.fx.clear();
    this.sign = this.caption = null;
    if (!this.gate) this.act = w.act;
    this.lid = this.shut = this.hush = 0;
    this.runner.reset(this.rx, w.y);
    for (const t of w.trains) for (const c of t.cars) c.dip = c.dipV = 0;
  }

  say(text: string): void { this.caption = { text, t: 0 }; }

  event(e: GameEvent, w: World, quiet = false): void {
    this.fx.mute = quiet;
    const x = this.rx;
    const y = w.y;
    const fx = this.fx;
    switch (e.type) {
      case 'jump': this.runner.impact(-4); fx.puff(x - 6, y - 4, -120, -20, 26, 0.45); break;
      case 'land':
        this.runner.impact(e.hard ? 7 : 4.5);
        fx.puff(x - 14, y - 4, -170, -26, 34, 0.5);
        fx.puff(x + 12, y - 4, 60, -20, 26, 0.45);
        fx.sparks(x, y - 2, e.hard ? 9 : 4, C.paper, 170, 0.5);
        if (e.hard) fx.kick(5);
        break;
      case 'car': fx.sparks(x + 4, y, 4, C.amberHot, 200, 0.7); break;
      case 'ship': {
        this.fx.hush();
        fx.kick(9);
        fx.flash = 0.5;
        fx.flashColor = C.amber;
        fx.ring(x, y - 10, C.amberHot, 150);
        fx.tickets(x, y - 10, e.full ? 30 : 14, [C.amber, C.amberHot, C.paper, '#D9822B']);
        for (let i = 0; i < 9; i++) fx.puff(x + 60 + Math.random() * 40, y - 10, -60 + Math.random() * 190, -190 - Math.random() * 210, 50 + Math.random() * 55, 1.2);
        // The first few launches have arrows beside the runner, so the words start above them.
        const lift = this.teaching ? 84 : 0;
        fx.word(`+${e.points}`, x + 58, y - 176 - lift, C.amberHot, e.train.pinned ? 56 : 42);
        fx.word(e.train.pinned ? `${e.train.spec.label} WAITED FOR YOU` : `${e.train.spec.label} ${e.full ? 'SHIPPED' : 'HALF DONE'}`, x + 58, y - 138 - lift, C.paper, 26);
        break;
      }
      case 'trip':
        fx.kick(15);
        fx.sparks(x + 8, y - 18, 16, C.paper, 460, 0.5);
        fx.word(PINGS[Math.floor(Math.random() * PINGS.length)]!, x + 40, y - 78, C.paper, 26);
        break;
      case 'detach': {
        const roof = T.ROOF[e.track]!;
        if (e.x > -400) fx.sparks(this.rx + e.x, roof + 72, 12, C.red, 330, 0.3);
        if (e.mine) { fx.kick(5); fx.word('UNCOUPLED', x + 40, y - 78, C.red, 30); }
        break;
      }
      case 'save':
        fx.word('SAVED +50', x + 40, y - 70, C.amberHot, 38);
        fx.ring(x, y, C.amberHot, 110);
        break;
      case 'reel':
        fx.flash = 0.45;
        fx.flashColor = C.violet;
        fx.ring(x, y, C.violetHot, 130);
        fx.word(e.fell ? 'THE FEED CAUGHT YOU' : 'JUST FOR A SECOND', x + 40, y - 84, C.violetHot, 30);
        if (w.stats.reelFalls === 1) fx.word('THE CLOCK RUNS x4 DOWN HERE', x + 40, y - 46, C.paper, 24);
        break;
      case 'reelTick':
        if (e.points > 0) fx.word(`+${e.points}`, x + 30, y - 58, C.violetHot, 18 + Math.min(20, e.points * 0.6));
        else if (Math.random() < 0.4) fx.word('+0', x + 30, y - 58, C.haze, 20);
        break;
      case 'act': {
        const text = PLACES[e.act]!;
        this.sign = { text, sub: RULES[e.act]!, t: w.sleeping ? -1.4 : -0.5 };
        if (w.sleeping || this.calm) this.act = e.act;
        else this.gate = { x: this.view.w + 260, from: this.act, to: e.act };
        break;
      }
      case 'say': this.say(e.line); break;
      case 'near':
        fx.sparks(x + 2, y + 6, 5, C.paper, 220, 0.2);
        fx.word(`CLOSE +${e.points}`, x + 34, y - 56, C.paper, 22);
        break;
      case 'falling': if (e.first) fx.ring(x, T.ROOF[2], C.violetHot, 210); break;
      case 'sleeperNear': this.sign = { text: 'THE SLEEPER', sub: e.first ? 'DIVE INTO ONE HATCH. IT WILL WAIT FOR YOU.' : 'PICK ONE. LET THE REST GO.', t: -1.1, blue: true }; break;
      case 'board':
        fx.hush();
        fx.ring(x, y, C.blueHot, e.first ? 260 : 130);
        for (let i = 0; i < 6; i++) fx.puff(x - 60 + i * 24, y - 2, -30, -26, 44, 1);
        break;
      case 'sleep': fx.clear(); this.lid = Math.max(this.lid, 0.5); break;
      case 'wake': this.runner.reset(this.rx, w.y); this.pan = 0; break;
      case 'dawn':
        fx.clear();
        if (w.stats.sleptMinutes) { fx.flash = 0.6; fx.flashColor = '#FFC08A'; }
        this.sign = { text: '6:00 AM', sub: w.stats.sleptMinutes ? 'LAST STOP. IT IS MORNING.' : 'LAST STOP. YOU NEVER CLOSED YOUR EYES.', t: -0.5 };
        break;
      default: break;
    }
  }

  private pose(w: World): Pose {
    if (w.ended) return 'sit';
    if (w.tripT > 0.12) return 'trip';
    if (w.grounded) return 'run';
    if (w.diving) return 'dive';
    if (w.vy < -60) return 'up';
    return w.launched && w.input.held ? 'float' : 'fall';
  }

  /** Watches real frame times and trades resolution for smoothness on slow machines. */
  private pacing(dt: number): void {
    if (++this.frames < 90) return;
    this.slow = this.slow * 0.97 + (dt > 0.0225 ? 1 : 0) * 0.03;
    if (this.slow > 0.55 && this.cap > 0.8) { this.cap = Math.max(0.8, Math.min(this.cap, window.devicePixelRatio || 1) * 0.75); this.slow = 0; this.frames = 0; this.resize(); }
  }

  render(w: World, o: FrameOptions): void {
    const { g, view: v } = this;
    const dt = o.paused ? 0 : Math.min(0.05, o.dt);
    this.pacing(o.dt);
    const flow = w.ended ? 0.55 : w.timeScale;
    this.time += dt * (w.ended ? 1 : flow);
    const speed = w.ended ? 330 : (560 + w.runSpeed * (w.sleeping ? 1 : w.pace)) * (w.onReel ? 1.15 : 1);
    this.ground += speed * dt * flow;
    if (w.ended) this.endT += dt;

    const y = w.grounded ? w.y + (w.car?.dip ?? 0) : w.y + w.vy * o.lead;
    // On tall screens the morning note sits below, so the view slides up to make room.
    const rx = v.w * (v.w < 900 ? 0.24 : o.stage === 'title' ? 0.52 : 0.27);
    this.rx += (rx - this.rx) * (this.frames < 2 ? 1 : Math.min(1, dt * 3));
    const wantShift = o.stage === 'end' && v.h > 900 ? v.h * 0.35 : 0;
    this.shift += (wantShift - this.shift) * Math.min(1, dt * 2.4);
    v.top = this.baseTop + this.shift + this.lift;
    v.bottom = v.top + v.h;
    const wantPan = o.stage === 'title' ? (v.h > 900 ? 0 : -120) : Math.min(0, (y - 330) * 0.46);
    this.pan += (wantPan - this.pan) * Math.min(1, dt * 6);
    // The bridge opens the view up: you should feel how high the crossing is.
    const base = this.act === 1 && o.stage === 'play' && v.h < 900 ? 0.94 : 1;
    const wantZoom = this.calm || !w.launched ? base : base * 0.93;
    this.zoom += (wantZoom - this.zoom) * Math.min(1, dt * (w.launched ? 5 : 3));
    const pose = this.pose(w);
    this.teaching = !!o.choice;
    // Near the Sleeper the rest of the night steps back.
    const sleeper = w.trains.find((t) => t.kind === 'sleeper');
    const s0 = sleeper ? sleeper.cars[0]!.x : 0;
    const s1 = sleeper ? sleeper.cars.at(-2)!.x + 200 : 0;
    const calmness = o.stage !== 'play' || !sleeper || s1 < 0 || w.sleeping ? 0 : w.on === sleeper ? 1 : 0.6 * T.clamp(1 - s0 / 1100);
    this.hush += (calmness - this.hush) * Math.min(1, dt * (calmness > this.hush ? 5 : 2.4));
    this.runner.update(dt * Math.max(0.35, flow), this.rx, y, w.ended ? 300 : 900 + w.runSpeed * w.pace, w.grounded ? 0 : w.vy, this.time, pose);
    this.fx.update(dt * Math.max(0.5, flow), w.ended ? 60 : w.runSpeed * w.pace);
    this.scoreShown += (w.score - this.scoreShown) * Math.min(1, dt * 10);
    this.updateMoon(w, o, dt);
    this.emit(w, dt);

    const s = this.scale;
    const shake = this.fx.shake;
    g.setTransform(s, 0, 0, s, 0, -v.top * s);
    const visualMinute = o.stage === 'title' ? 60 : w.minute;
    this.scenery.sky(g, v, visualMinute, this.time, this.moon);
    this.places(w, dt, visualMinute);
    this.quiet(s0, !!sleeper && s0 > 0);

    const jx = (Math.random() - 0.5) * shake;
    const jy = (Math.random() - 0.5) * shake;
    const inScene = (draw: () => void): void => {
      g.save();
      g.translate(jx, jy - this.pan);
      g.translate(this.rx, 430);
      g.scale(this.zoom, this.zoom);
      g.translate(-this.rx, -430);
      draw();
      g.restore();
    };
    inScene(() => { this.stage(w, o, y, pose); this.fx.draw(g); });
    this.weather(w, dt, o.stage);
    this.grade(w);
    // Pings go on after the grade, so they are at full brightness from the moment they come into view.
    inScene(() => {
      if (this.frame && !w.ended) for (const t of w.trains) this.art.pings(g, t, this.frame, T.ROOF[t.track]);
      this.tags(w, o, y);
    });
    if (o.stage !== 'title') this.lids(w, dt, y);
    if (o.stage !== 'title' && !(w.sleeping && w.sleepT < T.WAKE_AT + 0.4)) this.placard(w, dt);
    if (o.stage === 'play' && !(w.sleeping && w.sleepT < T.WAKE_AT + 0.4)) this.hud(w, o, dt);
  }

  private updateMoon(w: World, o: FrameOptions, dt: number): void {
    const v = this.view;
    const wide = v.w > v.h * 0.95;
    const p = w.minute / T.NIGHT_MIN;
    const goal = o.stage === 'title'
      ? { x: wide ? v.w * 0.73 : v.w * 0.5, y: wide ? v.top + 200 : v.top + v.h * 0.4, r: wide ? 128 : 150 }
      : { x: v.w * T.lerp(0.86, 0.56, p), y: v.top + (v.h > 900 ? 330 : 128) - Math.sin(p * Math.PI) * 26, r: wide ? 46 : 74 };
    const k = this.frames < 2 ? 1 : Math.min(1, dt * 2.6);
    this.moon.x += (goal.x - this.moon.x) * k;
    this.moon.y += (goal.y - this.moon.y) * k;
    this.moon.r += (goal.r - this.moon.r) * k;
  }

  private emit(w: World, dt: number): void {
    if (w.ended || w.sleeping) return;
    if (w.grounded && Math.random() < dt * 9 && this.act < 2) this.fx.puff(this.rx - 8, w.y - 2, -90, -14, 13, 0.3);
    for (const t of w.trains) {
      const e = t.cars.at(-1)!;
      if (t.kind === 'long' && e.x > -400 && e.x + this.rx < this.view.w && Math.random() < dt * 15) {
        this.fx.puff(this.rx + e.x + 147, T.ROOF[t.track] - 4, 230, -150 - Math.random() * 70, 34 + Math.random() * 24, 1.3);
      }
    }
  }

  /* ---------- places ---------- */

  private places(w: World, dt: number, minute: number): void {
    const { g, view: v } = this;
    const draw = (act: number) => this.scenery.place(g, act, v, this.ground, this.pan, minute, this.time, this.moon.x);
    if (!this.gate) { draw(this.act); return; }
    const gate = this.gate;
    gate.x -= dt * 1050 * w.timeScale;
    const cut = Math.max(0, Math.min(v.w, gate.x));
    g.save(); g.beginPath(); g.rect(0, v.top, cut, v.h); g.clip(); draw(gate.from); g.restore();
    g.save(); g.beginPath(); g.rect(cut, v.top, v.w - cut, v.h); g.clip(); draw(gate.to); g.restore();
    // The tunnel mouth you pass through to get there.
    g.fillStyle = '#080A1A';
    g.fillRect(gate.x - 110, v.top, 220, v.h);
    g.fillStyle = '#161B3C';
    g.fillRect(gate.x - 110, v.top, 5, v.h);
    for (let y = v.top; y < v.bottom; y += 34) g.fillRect(gate.x - 104, y, 208, 1.5);
    if (gate.x < -220) { this.act = gate.to; this.gate = null; }
  }

  private bed(y: number, right: number, act: number): void {
    const g = this.g;
    const wet = act === 1 ? '#0A1030' : '#0A0D22';
    g.fillStyle = wet;
    g.fillRect(-120, y - 4, right + 240, act === 1 ? 17 : 26);
    g.fillStyle = '#29325F';
    g.fillRect(-120, y - 4, right + 240, 2);
    g.fillStyle = 'rgba(150,165,225,.16)';
    const gap = 46;
    for (let x = -((this.ground * 1.02) % gap) - 60; x < right + 120; x += gap) g.fillRect(x, y + 3, 22, 3);
    if (act === 1) {
      g.fillStyle = 'rgba(84,104,180,.5)';
      g.fillRect(-120, y + 11, right + 240, 1.6);
    }
  }

  private masts(right: number, act: number): void {
    const g = this.g;
    const gap = 660;
    const off = -(this.ground % gap);
    const col = act === 2 ? '#14173A' : '#0B0F28';
    g.strokeStyle = act === 2 ? 'rgba(20,23,58,.8)' : 'rgba(110,124,184,.34)';
    g.lineWidth = 1.4;
    for (const [yy, sag] of [[128, 20], [164, 9]] as const) {
      g.beginPath();
      for (let x = off - gap; x < right + gap; x += gap) { g.moveTo(x, yy); g.quadraticCurveTo(x + gap / 2, yy + sag * 2, x + gap, yy); }
      g.stroke();
    }
    g.fillStyle = col;
    for (let x = off - gap; x < right + gap; x += gap) {
      g.fillRect(x - 5, 96, 10, 330);
      g.fillRect(x - 48, 122, 96, 6);
      g.fillRect(x - 40, 160, 80, 4);
      g.fillStyle = rgba(C.haze, 0.4);
      g.fillRect(x - 5, 96, 1.5, 330);
      g.fillStyle = col;
    }
  }

  private stage(w: World, o: FrameOptions, y: number, pose: Pose): void {
    const g = this.g;
    const right = this.view.w / this.zoom + 60;
    const act = this.gate ? (this.gate.x > this.rx ? this.gate.from : this.gate.to) : this.act;
    const lead = w.sleeping || w.ended ? 0 : w.runSpeed * w.pace * o.lead;
    const drift = w.ended ? this.endT * this.endT * 150 + this.endT * 60 : 0;
    const f: TrainFrame = { rx: this.rx - lead, right, time: this.time, now: w.time, near: false };
    this.frame = f;
    const mine = w.on;
    const frame = (t: Train): TrainFrame => (w.ended && t !== mine ? { ...f, rx: f.rx + drift } : f);

    // Where the bridge is on screen; during a crossing, the tunnel mouth is its edge.
    const edge = this.gate ? this.rx + (this.gate.x - this.rx) / this.zoom : 0;
    const span: [number, number] | null = !this.gate ? (this.act === 1 ? [-200, right + 200] : null)
      : this.gate.to === 1 ? [edge, right + 200] : this.gate.from === 1 ? [-200, edge] : null;
    const low0 = this.view.bottom / this.zoom + 200;
    const only = (x0: number, x1: number, draw: () => void) => {
      if (x1 <= x0) return;
      g.save(); g.beginPath(); g.rect(x0, -1400, x1 - x0, 3200); g.clip(); draw(); g.restore();
    };
    if (!span) this.masts(right, act);
    else {
      if (span[0] > -200) only(-200, span[0], () => this.masts(right, 0));
      if (span[1] < right + 200) only(span[1], right + 200, () => this.masts(right, 2));
      only(span[0], span[1], () => bridgeBack(g, this.ground, right, low0, this.glow));
    }
    for (const track of [0, 1] as const) {
      const roof = T.ROOF[track];
      const bed = roof + 113;
      this.bed(bed, right, act);
      const here = w.trains.filter((t) => t.track === track);
      for (const t of here) this.art.reflection(g, t, frame(t), roof, bed + 3, 20);
      for (const t of here) this.art.train(g, t, frame(t), roof);
    }

    const roof = T.ROOF[2];
    const bottom = this.view.bottom / this.zoom + 80;
    g.fillStyle = '#080A1C';
    if (!span) g.fillRect(-120, roof + 104, right + 240, bottom - roof);
    else { g.fillRect(-200, roof + 104, span[0] + 200, bottom - roof); g.fillRect(span[1], roof + 104, right + 200 - span[1], bottom - roof); }
    this.bed(roof + 113, right, act);
    // Wet ballast: the feed's glow is always on the ground beneath you.
    const [, , low] = skyAt(w.minute);
    const wet = g.createLinearGradient(0, roof + 116, 0, roof + 300);
    wet.addColorStop(0, rgba(C.violet, 0.3 + (w.onReel ? 0.15 : 0)));
    wet.addColorStop(0.35, rgba(low, 0.12));
    wet.addColorStop(1, 'rgba(8,10,28,0)');
    g.fillStyle = wet;
    g.fillRect(-120, roof + 116, right + 240, 190);
    g.fillStyle = 'rgba(214,200,255,.12)';
    for (let i = 0; i < 26; i++) {
      const d = i / 26;
      const x = (((i * 173 - this.ground * (1 + d * 0.5)) % (right + 300)) + right + 300) % (right + 300) - 150;
      g.fillRect(x, roof + 124 + d * d * 220, 40 + d * 130, 1.4 + d * 1.6);
    }
    this.art.reel(g, f, roof, w.ended ? w.odo - drift : w.odo * 1.0 + lead - this.rx, w.reelTitles, w.onReel ? 1 : 0);

    if (span) only(span[0], span[1], () => bridgeShade(g, this.ground, right, low0));
    if (!w.grounded && !w.ended && y > 446) this.catchLight(roof, T.clamp((y - 446) / 110));
    if (w.onReel && !w.ended) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const up = g.createLinearGradient(0, roof - 130, 0, roof);
      up.addColorStop(0, rgba(C.violet, 0));
      up.addColorStop(1, rgba(C.violet, 0.42));
      g.fillStyle = up;
      g.fillRect(this.rx - 150, roof - 130, 300, 130);
      g.restore();
    }
    if (!w.grounded) {
      // A soft shadow on whatever is about to catch you.
      const under = this.roofBelow(w);
      g.fillStyle = `rgba(5,6,15,${0.5 - Math.min(0.35, (under - y) / 900)})`;
      g.beginPath(); g.ellipse(this.rx, under + 1, 20, 3.4, 0, 0, 7); g.fill();
    }
    if (!w.sleeping || w.sleepT > T.WAKE_AT) this.runner.draw(g, this.rx, y, pose, w.odo / 33, o.scarf, this.glow, w.ended ? 0.15 : 0.32);
    if (o.touch && o.stage === 'play' && this.view.h > 900) this.thumbs(w);
  }

  /** The feed reaches up for you before you land on it. */
  private catchLight(roof: number, k: number): void {
    const g = this.g;
    g.save();
    g.globalCompositeOperation = 'lighter';
    const up = g.createLinearGradient(0, roof - 210, 0, roof);
    up.addColorStop(0, rgba(C.violet, 0));
    up.addColorStop(1, rgba(C.violet, 0.6 * k));
    g.fillStyle = up;
    g.beginPath(); g.moveTo(this.rx - 60, roof - 210); g.lineTo(this.rx + 60, roof - 210); g.lineTo(this.rx + 190, roof); g.lineTo(this.rx - 190, roof); g.fill();
    g.restore();
  }

  /** Dims the scenery and lights the edge of the screen the Sleeper is coming from. */
  private quiet(ahead: number, coming: boolean): void {
    if (this.hush < 0.01) return;
    const { g, view: v } = this;
    g.fillStyle = rgba('#050A1C', 0.62 * this.hush);
    g.fillRect(0, v.top, v.w, v.h);
    if (!coming) return;
    const x = Math.min(v.w, this.rx + ahead);
    const glow = g.createLinearGradient(x - 420, 0, x + 40, 0);
    glow.addColorStop(0, rgba(C.blue, 0));
    glow.addColorStop(1, rgba(C.blue, 0.34 * this.hush));
    g.fillStyle = glow;
    g.fillRect(x - 420, v.top, v.w - x + 420, v.h);
  }

  /** Everything the game says next to the runner. Drawn over the scene and under the eyelids. */
  private tags(w: World, o: FrameOptions, y: number): void {
    if (o.stage !== 'play' || w.sleeping) return;
    const g = this.g;
    if (o.teach) {
      const first = w.trains.find((t) => t.id === 1);
      const car = first?.cars[2];
      const ping = car?.hazards[0];
      const x = car && ping ? this.rx + car.x + ping.at : -999;
      if (x > -200 && x < this.view.w + 200) {
        // A sign hung on the line, with its arrow over the exact spot to leave the roof.
        const at = x - 86;
        g.font = font(36, 800);
        const wide = g.measureText(o.teach.jump).width + 40;
        g.fillStyle = '#04050C';
        g.fillRect(at - wide / 2 + 12, 128, 4, 100); g.fillRect(at + wide / 2 - 16, 128, 4, 100);
        g.fillStyle = C.paper;
        g.beginPath(); g.roundRect(at - wide / 2, 220, wide, 56, 6); g.fill();
        g.fillStyle = C.ink;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(o.teach.jump, at, 250);
        const bob = Math.sin(this.time * 9) * 4;
        g.fillStyle = C.paper;
        g.beginPath(); g.moveTo(at - 13, 352 + bob); g.lineTo(at, 334 + bob); g.lineTo(at + 13, 352 + bob); g.fill();
        g.fillRect(at - 3.5, 350 + bob, 7, 34);
      }
    }
    if (o.choice && w.launched && !w.diving && w.vy > -760) {
      this.arrowTag(o.choice.up, this.rx + 44, y - 62, -1);
      this.arrowTag(o.choice.down, this.rx + 44, y + 34, 1);
    } else if (o.prompt) this.promptTag(o.prompt, this.rx + 34, y - 108, w.on?.kind === 'sleeper');
  }

  private arrowTag(text: string, x: number, y: number, dir: number): void {
    const g = this.g;
    g.font = font(25, 700);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const w = g.measureText(text).width + 54;
    g.fillStyle = C.paper;
    g.beginPath(); g.roundRect(x, y - 19, w, 38, 6); g.fill();
    g.fillStyle = C.ink;
    g.fillText(text, x + 40, y + 1.5);
    g.save();
    g.translate(x + 21, y);
    g.rotate(dir * 0.6);
    g.fillRect(-10, -2, 13, 4);
    g.beginPath(); g.moveTo(2, -7); g.lineTo(12, 0); g.lineTo(2, 7); g.fill();
    g.restore();
  }

  private roofBelow(w: World): number {
    for (const track of [0, 1]) {
      if (T.ROOF[track]! < w.y || (track === 0 && w.diving)) continue;
      if (w.trains.some((t) => t.track === track && t.cars.some((c) => c.x < 10 && c.x + c.w > -10))) return T.ROOF[track]!;
    }
    return T.ROOF[2];
  }

  /** On tall phones the ground below the trains is where your thumbs rest, so say what each one does. */
  private thumbs(w: World): void {
    const g = this.g;
    const y = this.view.bottom - (this.view.bottom - 720) * 0.42 + this.pan;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font(34, 700);
    for (const [x, text, on] of [[0.25, 'DIVE', w.diving], [0.75, 'JUMP', w.input.held]] as const) {
      g.fillStyle = `rgba(174,182,224,${on ? 0.95 : 0.34})`;
      const cx = this.view.w * x;
      g.fillText(text, cx, y);
      const d = text === 'DIVE' ? 1 : -1;
      g.beginPath(); g.moveTo(cx - 15, y + d * 36 - d * 9); g.lineTo(cx + 15, y + d * 36 - d * 9); g.lineTo(cx, y + d * 36 + d * 9); g.fill();
    }
  }

  /** `below` keeps the tag off the Sleeper's hatch signs. */
  private promptTag(text: string, x: number, y0: number, below = false): void {
    const g = this.g;
    const y = below ? y0 + 226 : y0;
    g.font = font(below ? 29 : 25, 700);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const w = g.measureText(text).width + 28;
    g.fillStyle = C.paper;
    g.beginPath(); g.roundRect(x, y - 19, w, 38, 6); g.fill();
    g.beginPath();
    if (below) { g.moveTo(x + 10, y - 18); g.lineTo(x - 4, y - 44); g.lineTo(x + 28, y - 18); } else { g.moveTo(x + 10, y + 18); g.lineTo(x - 6, y + 32); g.lineTo(x + 28, y + 18); }
    g.fill();
    g.fillStyle = C.ink;
    g.fillText(text, x + 14, y + 1.5);
  }

  /* ---------- air ---------- */

  private weather(w: World, dt: number, stage: Stage): void {
    const { g, view: v } = this;
    const wetness = stage === 'title' ? 0.9 : w.minute < 250 ? [1, 0.75, 0.6][this.act]! : 0.6 * (1 - T.smooth((w.minute - 262) / 60));
    if (wetness <= 0.02) return;
    const slant = 0.42;
    const n = Math.floor(this.rain.length * wetness * (this.calm ? 0.5 : 1));
    for (const [lo, hi, width, alpha] of [[0.4, 0.7, 1, 0.2], [0.7, 1.01, 1.7, 0.32]] as const) {
      g.strokeStyle = `rgba(178,192,240,${alpha})`;
      g.lineWidth = width;
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const d = this.rain[i]!;
        if (d.z < lo || d.z >= hi) continue;
        d.y += dt * 1.9 * d.z * w.timeScale;
        d.x -= dt * 1.05 * d.z * w.timeScale;
        if (d.y > 1.05) { d.y = -0.08; d.x = Math.random() * 1.5; }
        if (d.x < -0.1) d.x += 1.5;
        const len = 32 * d.z;
        const x = d.x * v.w;
        const y = v.top + d.y * v.h;
        g.moveTo(x, y);
        g.lineTo(x - len * slant * -1, y - len);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(210,220,250,.5)';
    for (const roof of T.ROOF) for (let i = 0; i < 5 * wetness; i++) {
      const x = Math.random() * v.w;
      g.fillRect(x, roof - this.pan - 3 - Math.random() * 5, 1.6, 2.6);
    }
  }

  private grade(w: World): void {
    const { g, view: v } = this;
    g.drawImage(this.vignette, 0, v.top, v.w, v.h);
    if (w.onReel && !w.ended) {
      g.fillStyle = rgba(C.violet, 0.1);
      g.fillRect(0, v.top, v.w, v.h);
    }
    if (w.ended && !w.stats.sleptMinutes) {
      // Nobody slept, so the sunrise doesn't get to be beautiful.
      g.save();
      g.globalCompositeOperation = 'saturation';
      g.fillStyle = `rgba(110,110,110,${0.78 * T.smooth(this.endT / 1.5)})`;
      g.fillRect(0, v.top, v.w, v.h);
      g.restore();
    }
    if (this.fx.flash > 0 && !this.calm) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = this.fx.flash * 0.5;
      g.fillStyle = this.fx.flashColor;
      g.fillRect(0, v.top, v.w, v.h);
      g.restore();
    }
  }

  /* ---------- eyelids ---------- */

  /**
   * Tired eyes threaten and never blind you. The lids stop at a band that always holds
   * both roofs, the runner and the next car's length of air. Only sleep closes them.
   */
  private lids(w: World, dt: number, y: number): void {
    const { g, view: v } = this;
    const f = w.fatigue;
    let target = 0;
    if (!w.ended && !w.sleeping) {
      target = T.smooth((f - 0.34) / 0.66) * (0.86 + 0.05 * Math.sin(this.time * 1.4));
      this.blinkIn -= dt;
      if (this.blinkIn <= 0 && f > 0.55) { this.blink = f > 0.92 ? 0.34 : 0.22; this.blinkIn = T.lerp(5.5, 2.6, (f - 0.55) / 0.45) * (0.7 + Math.random() * 0.6); }
      if (this.blink > 0) { this.blink -= dt; target = 1; }
    }
    const shut = w.sleeping && w.sleepT < T.WAKE_AT + 0.25 ? 1 : 0;
    this.lid += (target - this.lid) * Math.min(1, dt * (this.blink > 0 ? 18 : 7));
    this.shut += (shut - this.shut) * Math.min(1, dt * (shut ? 7 : 3.4));
    const k = this.lid;
    if (k < 0.012 && this.shut < 0.012) return;

    const onScreen = (at: number) => 430 + (at - 430) * this.zoom - this.pan;
    const bandTop = Math.min(onScreen(T.ROOF[0]) - 104, onScreen(y) - 84);
    const bandBottom = Math.max(onScreen(T.ROOF[1]) + 108, onScreen(y) + (w.onReel ? 96 : 40));
    this.band = [bandTop, bandBottom];
    const mid = 400 - this.pan * 0.5;
    const upper = T.lerp(v.top + (bandTop - v.top) * k, mid + 8, this.shut);
    const lower = T.lerp(v.bottom - (v.bottom - bandBottom) * k, mid - 8, this.shut);
    const arc = (1 - this.shut) * 80;
    // A blink dims the band for a moment. It stays readable.
    if (this.shut < 0.5 && this.blink > 0) { g.fillStyle = 'rgba(4,5,12,.3)'; g.fillRect(0, bandTop - 40, v.w, bandBottom - bandTop + 80); }
    for (let i = 4; i >= 0; i--) {
      g.globalAlpha = i === 0 ? 1 : 0.26;
      g.fillStyle = '#04050C';
      const soft = (4 - i) * 12 * (1 - this.shut);
      g.beginPath();
      g.moveTo(-10, v.top - 10); g.lineTo(-10, upper - soft);
      g.quadraticCurveTo(v.w / 2, upper - soft - arc, v.w + 10, upper - soft);
      g.lineTo(v.w + 10, v.top - 10); g.fill();
      g.beginPath();
      g.moveTo(-10, v.bottom + 10); g.lineTo(-10, lower + soft);
      g.quadraticCurveTo(v.w / 2, lower + soft + arc * 0.7, v.w + 10, lower + soft);
      g.lineTo(v.w + 10, v.bottom + 10); g.fill();
    }
    g.globalAlpha = 1;
    if (w.sleeping && w.sleepInfo && w.sleepT > 0.28) this.dream(w);
  }

  private dream(w: World): void {
    const { g, view: v } = this;
    const t = w.sleepT - 0.28;
    const a = T.clamp(t * 5) * (1 - T.smooth((w.sleepT - T.WAKE_AT - 0.05) / 0.45));
    if (a <= 0) return;
    const info = w.sleepInfo!;
    const cx = v.w / 2;
    const cy = 350;
    g.save();
    g.globalAlpha = a;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // Everything you let go of, passing in the dark.
    info.gone.forEach((name, i) => {
      const x = cx + v.w * (0.62 - t * (0.5 + i * 0.09)) + i * 90;
      g.fillStyle = rgba(C.haze, 0.75);
      g.font = font(28 + (i % 2) * 8, 500);
      g.fillText(name, x, [cy - 158, cy + 196, cy - 206, cy + 150][i % 4]!);
    });
    const h = Math.min(74, v.w / 9);
    const clock = T.clockText(w.minute);
    const cw = flapWidth(clock, h);
    drawFlaps(g, clock, cx - cw / 2, cy - h - 16, h, 9, C.blueHot, '', this.scale);
    g.fillStyle = C.blue;
    g.font = font(24, 600);
    g.fillText('YOU CHOSE ONE THING AND CLOSED YOUR EYES', cx, cy + 22);
    const lh = Math.min(46, (v.w - 60) / (info.chosen.length * 0.68));
    drawFlaps(g, info.chosen, cx - flapWidth(info.chosen, lh) / 2, cy + 48, lh, t - 0.2, C.amberHot, '', this.scale);
    g.restore();
  }

  /* ---------- on-screen text ---------- */

  private hud(w: World, o: FrameOptions, dt: number): void {
    const { g, view: v } = this;
    const x = 26;
    const top = v.top + 24;
    const tall = v.h > 900;
    const k = tall ? 1.35 : 1;
    drawFlaps(g, T.clockText(w.minute), x, top, 34 * k, 9, w.onReel ? C.violetHot : C.paper, '', this.scale);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = C.paper;
    g.font = font(40 * k, 800);
    const score = String(Math.round(this.scoreShown / 10) * 10);
    const sy = top + 78 * k;
    g.fillText(score, x, sy);
    let sx = x + g.measureText(score).width + 12;
    if (w.combo > 1) {
      g.fillStyle = C.amber;
      g.font = font(24 * k, 700);
      const c = `x${(1 + 0.25 * Math.min(8, w.combo - 1)).toFixed(2).replace(/\.?0+$/, '')}`;
      g.fillText(c, sx, sy);
      sx += g.measureText(c).width + 12;
    }
    g.fillStyle = w.stats.sleptMinutes ? C.blue : rgba(C.blue, 0.8);
    g.font = font(21 * k, 600);
    g.fillText(w.stats.sleptMinutes ? `SLEPT ${T.sleptText(w.stats.sleptMinutes)}   SCORE x${w.rest}` : `NO SLEEP YET   SCORE x${w.rest}`, x, top + 106 * k);

    // Who is dispatching: a lamp, not a badge.
    const ly = top + 128 * k;
    g.fillStyle = o.live ? '#8FF0C0' : '#6D7499';
    g.globalAlpha = o.live ? 0.75 + 0.25 * Math.sin(this.time * 3) : 0.8;
    g.beginPath(); g.arc(x + 5, ly - 5, 4 * k, 0, 7); g.fill();
    g.globalAlpha = 0.75;
    g.fillStyle = '#AEB6E0';
    g.font = font(17 * k, 500);
    g.fillText(o.live ? (o.taped ? 'DISPATCHER: GEMINI' : 'DISPATCHER: GEMINI LIVE') : 'DISPATCHER: LOCAL', x + 16, ly + 1);
    g.globalAlpha = 1;

    if (this.caption && !w.sleeping) {
      const c = this.caption;
      if (!this.sign) c.t += dt;
      const shown = c.text.slice(0, Math.floor(c.t * 46));
      const life = c.text.length / 46 + 4.2;
      if (c.t > life) this.caption = null;
      else if (shown) this.speak(shown, c.text, T.clamp((life - c.t) * 2.5), tall);
    }
    // Falling asleep on your feet: say what's wrong and what fixes it.
    if (w.fatigue > 0.82 && !w.sleeping && !o.taped) {
      g.globalAlpha = 0.6 + 0.4 * Math.sin(this.time * 5);
      g.textAlign = 'center';
      g.font = font(26, 700);
      g.fillStyle = C.blueHot;
      g.fillText('YOU NEED THE BLUE TRAIN', v.w / 2, v.bottom - (tall ? v.h * 0.16 : 22));
      g.globalAlpha = 1;
    }
  }

  private placard(w: World, dt: number): void {
    const s = this.sign;
    if (!s) return;
    const { g, view: v } = this;
    const tall = v.h > 900;
    s.t += dt;
    if (s.t > (w.ended ? 5.5 : 3.6)) { this.sign = null; return; }
    if (s.t <= 0) return;
    const inn = T.smooth(s.t / 0.35);
    const out = T.smooth((s.t - (w.ended ? 5 : 3.1)) / 0.45);
    // At dawn the numbers take the right side, so the sign hangs over the sunrise.
    const cx = w.ended && !tall ? v.w * 0.27 : v.w / 2;
    const room = w.ended && !tall ? v.w * 0.46 : v.w - 80;
    const h = Math.min(s.blue || w.ended ? 72 : 64, room / (s.text.length * 0.7));
    g.font = font(23, 600);
    const sub = Math.min(1, (room - 20) / g.measureText(s.sub).width);
    const fw = Math.max(flapWidth(s.text, h), g.measureText(s.sub).width * sub);
    const yy = v.top + (tall ? (w.ended ? 34 : v.h * 0.27) : w.ended ? 40 : 84) - (1 - inn) * 120 - out * 260;
    g.fillStyle = '#04050C';
    g.fillRect(cx - fw * 0.36, yy - 300, 5, 300);
    g.fillRect(cx + fw * 0.36 - 5, yy - 300, 5, 300);
    g.fillStyle = s.blue ? '#0E2347' : 'rgba(6,8,20,.94)';
    g.beginPath(); g.roundRect(cx - fw / 2 - 18, yy - 14, fw + 34, h + 58, 6); g.fill();
    if (s.blue) { g.fillStyle = C.blue; g.fillRect(cx - fw / 2 - 18, yy + h + 40, fw + 34, 4); }
    const tw = flapWidth(s.text, h);
    drawFlaps(g, s.text, cx - tw / 2, yy, h, s.t - 0.25, s.blue ? C.blueHot : w.ended ? C.amberHot : C.paper, '', this.scale);
    g.save();
    g.translate(cx, yy + h + 27);
    g.scale(sub, 1);
    g.font = font(23, 600);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = s.blue ? C.blueHot : '#AEB6E0';
    g.fillText(s.sub, 0, 0);
    g.restore();
  }

  /** For the tests: where each live ping is on the canvas, and the band that must stay open. */
  probe(w: World): { pings: [number, number][]; band: [number, number]; rx: number; scale: number } {
    const at = (x: number, y: number): [number, number] => [
      (this.rx + (x - this.rx) * this.zoom) * this.scale, (430 + (y - 430) * this.zoom - this.pan - this.view.top) * this.scale];
    const pings = w.trains.flatMap((t) => t.cars.flatMap((c) => c.hazards.filter((h) => !h.hit).map((h) => at(this.rx + c.x + h.at, T.ROOF[t.track] + c.dip - 21))))
      .filter(([x]) => x > 20 && x < this.canvas.width - 20);
    return { pings, band: [(this.band[0] - this.view.top) * this.scale, (this.band[1] - this.view.top) * this.scale], rx: this.rx * this.scale, scale: this.scale };
  }

  private speak(shown: string, full: string, alpha: number, tall: boolean): void {
    const { g, view: v } = this;
    const size = tall ? 32 : 27;
    g.font = font(size, 600);
    const max = Math.min(v.w - (tall ? 90 : 560), 620);
    const lines: string[] = [];
    let line = '';
    for (const word of full.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width > max && line) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
    const wide = Math.max(...lines.map((l) => g.measureText(l).width));
    const x = v.w / 2 - wide / 2;
    const y = v.top + (tall ? v.h * 0.24 : 44);
    g.globalAlpha = alpha * 0.8;
    g.fillStyle = '#070918';
    g.beginPath(); g.roundRect(x - 48, y - size * 0.82, wide + 70, lines.length * size * 1.16 + 14, 6); g.fill();
    g.globalAlpha = alpha;
    // Loudspeaker
    g.fillStyle = C.paper;
    g.beginPath(); g.moveTo(x - 34, y - 6); g.lineTo(x - 28, y - 6); g.lineTo(x - 19, y - 14); g.lineTo(x - 19, y + 12); g.lineTo(x - 28, y + 4); g.lineTo(x - 34, y + 4); g.fill();
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    let left = shown.length;
    lines.forEach((l, i) => { if (left > 0) g.fillText(l.slice(0, left), x, y + i * size * 1.16); left -= l.length + 1; });
    g.globalAlpha = 1;
    g.textBaseline = 'alphabetic';
  }
}
