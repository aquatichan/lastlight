import { makeRng } from '../../shared/rng.js';
import type { Car, Train } from '../sim/world.js';
import { CARS, CAR_GAP, ENGINE_W, HATCH_REACH } from '../sim/tuning.js';
import { C, font, mix, rgba } from './palette.js';
import { drawFlaps, flapWidth } from './flap.js';

type G = CanvasRenderingContext2D;
type Look = 'quick' | 'local' | 'long' | 'sleeper';
const UP = 50;
const DOWN = 122;
const PAD = 14;
export const BODY_H = 94;
const VIDEO_W = 36;
const VIDEO_H = 66;

const wheels = (g: G, xs: number[], r = 10) => {
  for (const x of xs) {
    g.fillStyle = '#04050D';
    g.beginPath(); g.arc(x, 106, r, 0, 7); g.fill();
    g.strokeStyle = '#333C6C';
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(x, 106, r - 2.4, 0, 7); g.stroke();
  }
};

function passengers(g: G, r: () => number, x: number, y: number, w: number, h: number): void {
  if (r() < 0.45) return;
  g.fillStyle = 'rgba(40,20,20,.62)';
  const cx = x + w * (0.3 + r() * 0.4);
  g.beginPath(); g.arc(cx, y + h * 0.52, h * 0.15, 0, 7); g.fill();
  g.beginPath(); g.ellipse(cx, y + h * 1.02, h * 0.27, h * 0.36, 0, Math.PI, 0); g.fill();
}

function pane(g: G, x: number, y: number, w: number, h: number, rad: number | number[], lit: boolean, hue: string, hot: string): void {
  if (lit) {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, hot);
    grad.addColorStop(1, hue);
    g.fillStyle = grad;
  } else g.fillStyle = '#0B0E22';
  g.beginPath(); g.roundRect(x, y, w, h, rad); g.fill();
}

function drawCar(g: G, look: Look, w: number, engine: boolean, lit: boolean, seed: number): void {
  const r = makeRng(seed);
  const sleep = look === 'sleeper';
  const hue = sleep ? C.blue : C.amber;
  const hot = sleep ? C.blueHot : C.amberHot;
  const top = sleep ? '#1C3158' : look === 'long' ? '#2A2850' : look === 'quick' ? '#263260' : '#222B58';
  const foot = sleep ? '#0E1A38' : '#0F1330';
  const body = g.createLinearGradient(0, 0, 0, BODY_H);
  body.addColorStop(0, mix(top, '#FFFFFF', 0.06));
  body.addColorStop(0.12, top);
  body.addColorStop(1, foot);

  g.fillStyle = '#070916';
  g.fillRect(6, BODY_H - 4, w - 12, 12);
  wheels(g, engine && look === 'long' ? [24, 52, 88, 120, 152] : [26, 50, w - 50, w - 26], engine && look === 'long' ? 13 : 10);
  g.fillStyle = '#070916';
  g.fillRect(-CAR_GAP - 2, 66, CAR_GAP + 6, 12);

  if (engine && look === 'long') {
    // Steam: the cab is the roof you finish on, the boiler falls away ahead of it.
    g.fillStyle = body;
    g.beginPath(); g.roundRect(0, 0, 92, BODY_H, [6, 4, 0, 0]); g.fill();
    g.beginPath(); g.roundRect(88, 28, 84, 56, [0, 22, 10, 0]); g.fill();
    g.fillRect(140, 4, 15, 28); g.fillRect(135, 0, 25, 7);
    g.fillRect(108, 18, 18, 14);
    g.fillStyle = '#0A0D20';
    g.beginPath(); g.moveTo(150, 84); g.lineTo(w, 104); g.lineTo(150, 104); g.fill();
    g.strokeStyle = rgba(hot, 0.55); g.lineWidth = 1.5;
    for (const x of [104, 124, 146]) { g.beginPath(); g.moveTo(x, 30); g.lineTo(x, 82); g.stroke(); }
    pane(g, 14, 16, 26, 30, 4, lit, hue, hot); pane(g, 50, 16, 26, 30, 4, lit, hue, hot);
    g.fillStyle = lit ? hot : '#333';
    g.beginPath(); g.arc(170, 46, 6, 0, 7); g.fill();
    g.strokeStyle = '#3C4680'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(88, 108); g.lineTo(152, 104); g.stroke();
    return;
  }

  g.fillStyle = body;
  g.beginPath();
  if (engine && look !== 'local') {
    g.moveTo(0, 0); g.lineTo(w - 86, 0);
    g.bezierCurveTo(w - 30, 2, w - 6, 48, w, 80);
    g.lineTo(w - 2, BODY_H); g.lineTo(0, BODY_H);
  } else g.roundRect(0, 0, w, BODY_H, engine ? [4, 16, 6, 3] : [look === 'long' ? 9 : 4, look === 'long' ? 9 : 4, 3, 3]);
  g.fill();
  g.save();
  g.clip();

  if (sleep) {
    g.fillStyle = rgba(C.blue, 0.1);
    g.fillRect(0, 54, w, 3);
    const n = engine ? 2 : 5;
    for (let i = 0; i < n; i++) {
      const cx = engine ? 28 + i * 42 : (w / n) * (i + 0.5);
      pane(g, cx - 14, 15, 28, 28, 14, lit, '#4D8AD8', C.blueHot);
      g.fillStyle = 'rgba(20,38,78,.72)';
      g.beginPath(); g.moveTo(cx - 14, 15); g.quadraticCurveTo(cx - 2, 30, cx - 13, 43); g.lineTo(cx - 15, 43); g.lineTo(cx - 15, 15); g.fill();
      g.beginPath(); g.moveTo(cx + 14, 15); g.quadraticCurveTo(cx + 2, 30, cx + 13, 43); g.lineTo(cx + 15, 43); g.lineTo(cx + 15, 15); g.fill();
      g.strokeStyle = rgba(C.blueHot, 0.5); g.lineWidth = 1.5;
      g.beginPath(); g.arc(cx, 29, 15, 0, 7); g.stroke();
    }
  } else if (look === 'quick') {
    g.save();
    g.transform(1, 0, -0.28, 1, 10, 0);
    const n = engine ? 3 : 6;
    const pw = (w - 26 - (engine ? 40 : 0)) / n;
    for (let i = 0; i < n; i++) { pane(g, 8 + i * pw, 16, pw - 7, 24, 3, lit, hue, hot); if (lit) passengers(g, r, 8 + i * pw, 16, pw - 7, 24); }
    g.restore();
    g.fillStyle = hue;
    g.globalAlpha = lit ? 0.9 : 0.2;
    g.fillRect(0, 47, w, 3);
    g.globalAlpha = lit ? 0.35 : 0.08;
    g.fillRect(0, 52, w, 1.5);
    g.globalAlpha = 1;
  } else if (look === 'local') {
    const n = engine ? 3 : 4;
    const pw = (w - 24) / n;
    for (let i = 0; i < n; i++) {
      pane(g, 14 + i * pw, 13, pw - 12, 33, 4, lit, hue, hot);
      if (lit) passengers(g, r, 14 + i * pw, 13, pw - 12, 33);
      g.fillStyle = 'rgba(255,255,255,.12)';
      g.fillRect(14 + i * pw, 23, pw - 12, 1.2);
    }
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(w * 0.5 - 1, 8, 2, BODY_H);
  } else {
    const n = 6;
    const pw = (w - 20) / n;
    for (let i = 0; i < n; i++) {
      pane(g, 15 + i * pw, 12, pw - 13, 34, [12, 12, 2, 2], lit, hue, hot);
      if (lit) passengers(g, r, 15 + i * pw, 12, pw - 13, 34);
    }
    g.fillStyle = rgba(hue, lit ? 0.55 : 0.12);
    g.fillRect(8, 51, w - 16, 1.2);
    g.fillRect(8, 87, w - 16, 1.2);
  }
  g.fillStyle = 'rgba(0,0,0,.24)';
  g.fillRect(0, BODY_H - 7, w, 7);
  if (lit) {
    // Light spilling down the flank from the windows.
    const spill = g.createLinearGradient(0, 40, 0, BODY_H);
    spill.addColorStop(0, rgba(hue, 0.17));
    spill.addColorStop(1, rgba(hue, 0));
    g.fillStyle = spill;
    g.fillRect(0, 40, w, BODY_H - 40);
  }
  g.restore();
  if (engine) {
    g.fillStyle = lit ? hot : '#333';
    g.beginPath(); g.ellipse(look === 'local' ? w - 5 : w - 9, 70, 4, 6, 0, 0, 7); g.fill();
  }
}

export interface TrainFrame { rx: number; right: number; time: number; now: number; near: boolean }

export class TrainArt {
  private sprites = new Map<string, HTMLCanvasElement>();
  private beam: HTMLCanvasElement;
  private videoStart = performance.now();

  constructor(private scale: number) {
    this.beam = document.createElement('canvas');
    this.beam.width = 420;
    this.beam.height = 160;
    const g = this.beam.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 420, 0);
    grad.addColorStop(0, 'rgba(255,240,205,.5)');
    grad.addColorStop(1, 'rgba(255,240,205,0)');
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(0, 74); g.lineTo(420, 8); g.lineTo(420, 156); g.lineTo(0, 84); g.fill();
  }

  private sprite(look: Look, engine: boolean, lit: boolean, variant: number): HTMLCanvasElement {
    const key = `${look}${engine}${lit}${variant}`;
    let c = this.sprites.get(key);
    if (c) return c;
    const w = engine ? ENGINE_W : CARS[look].w;
    c = document.createElement('canvas');
    c.width = Math.ceil((w + PAD * 2) * this.scale);
    c.height = Math.ceil((UP + DOWN) * this.scale);
    const g = c.getContext('2d')!;
    g.scale(c.width / (w + PAD * 2), c.height / (UP + DOWN));
    g.translate(PAD, UP);
    drawCar(g, look, w, engine, lit, variant * 31 + w);
    this.sprites.set(key, c);
    return c;
  }

  private spriteFor(train: Train, car: Car): HTMLCanvasElement {
    return this.sprite(train.kind, car.engine, !car.detached, car.engine ? 0 : (car.index + train.id) % 3);
  }

  reflection(g: G, t: Train, f: TrainFrame, roof: number, bed: number, depth: number): void {
    g.save();
    g.beginPath(); g.rect(-200, bed, f.right + 400, depth); g.clip();
    g.globalAlpha = 0.3;
    g.translate(0, bed * 2 + 4);
    g.scale(1, -1);
    for (const c of t.cars) {
      const x = f.rx + c.x;
      if (x > f.right || x + c.w < -80) continue;
      g.drawImage(this.spriteFor(t, c), x - PAD, roof - UP, c.w + PAD * 2, UP + DOWN);
    }
    g.restore();
  }

  train(g: G, t: Train, f: TrainFrame, roof: number): void {
    const sleep = t.kind === 'sleeper';
    const edge = sleep ? C.blue : C.amber;
    for (const c of t.cars) {
      const x = f.rx + c.x;
      if (x > f.right + 40 || x + c.w < -120) continue;
      const y = roof + c.dip;
      if (c.engine && !c.detached) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.55;
        g.drawImage(this.beam, x + c.w - 14, y - 12, 420, 160);
        g.restore();
      }
      g.drawImage(this.spriteFor(t, c), x - PAD, y - UP, c.w + PAD * 2, UP + DOWN);

      const left = c.detachAt - f.now;
      const warn = !c.detached && !t.shipped && left < 0.7;
      const roofW = c.engine && t.kind !== 'local' ? c.w - 88 : c.w;
      g.fillStyle = c.detached || (warn && Math.floor(f.time * 14) % 2 === 0) ? C.red : t.pinned ? C.amberHot : edge;
      g.fillRect(x + 2, y - 1, roofW - 4, t.pinned ? 4 : 2.6);
      if (!c.detached) {
        g.globalAlpha = 0.16;
        g.fillRect(x + 2, y - 6, roofW - 4, 5);
        g.globalAlpha = 1;
      }
      if (c.index === 0 && !sleep) {
        g.fillStyle = C.red;
        g.globalAlpha = 0.65 + 0.35 * Math.sin(f.time * (t.armed ? 14 : 4));
        g.fillRect(x - 1, y + 58, 5, 12);
        g.globalAlpha = 1;
      }
      if (!c.engine && !sleep && (t.cars.length > 5 ? c.index % 2 === 0 : c.index !== 1)) this.nameplate(g, t, c, x, y);
      if (c.hatch) this.hatch(g, c, x, y, f);
      if (sleep && !c.engine && !c.hatch) this.sleeperName(g, x, y, c.w);
    }
  }

  /** Drawn after everything else in the scene, so nothing can ever cover one. */
  pings(g: G, t: Train, f: TrainFrame, roof: number): void {
    for (const c of t.cars) {
      const x = f.rx + c.x;
      if (x > f.right + 40 || x + c.w < -120) continue;
      for (const h of c.hazards) if (!h.hit) this.ping(g, x + h.at, roof + c.dip, h.icon, f.time);
    }
  }

  private nameplate(g: G, t: Train, c: Car, x: number, y: number): void {
    const lit = !c.detached;
    g.font = font(27, 800);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const label = t.spec.label;
    const pips = t.spec.stake * 9;
    const room = c.w - 34 - pips;
    const squeeze = Math.min(1, room / g.measureText(label).width);
    g.save();
    g.translate(x + 14, y + 71);
    g.scale(squeeze, 1);
    g.fillStyle = lit ? (t.pinned ? '#FFF3D6' : C.amberHot) : '#3A3F60';
    g.fillText(label, 0, 0);
    g.restore();
    g.fillStyle = lit ? C.amber : '#2A2F50';
    for (let i = 0; i < t.spec.stake; i++) { g.beginPath(); g.arc(x + c.w - 14 - i * 9, y + 71, 3, 0, 7); g.fill(); }
  }

  private sleeperName(g: G, x: number, y: number, w: number): void {
    g.font = font(27, 700);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = C.blueHot;
    g.fillText('S L E E P E R', x + w / 2, y + 73);
  }

  private hatch(g: G, c: Car, x: number, y: number, f: TrainFrame): void {
    const cx = x + c.w / 2;
    const over = Math.abs(c.x + c.w / 2) <= HATCH_REACH;
    const pulse = 0.6 + 0.4 * Math.sin(f.time * 6);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const glow = g.createLinearGradient(0, y - 88, 0, y);
    glow.addColorStop(0, rgba(C.blue, 0));
    glow.addColorStop(1, rgba(C.blue, over ? 0.62 : 0.22 + pulse * 0.14));
    g.fillStyle = glow;
    g.beginPath(); g.moveTo(cx - HATCH_REACH + 10, y); g.lineTo(cx - HATCH_REACH - 12, y - 88); g.lineTo(cx + HATCH_REACH + 12, y - 88); g.lineTo(cx + HATCH_REACH - 10, y); g.fill();
    g.restore();
    g.fillStyle = over ? '#FFFFFF' : C.blueHot;
    g.fillRect(cx - HATCH_REACH + 8, y - 3, (HATCH_REACH - 8) * 2, 6);
    g.fillStyle = C.blue;
    g.beginPath(); g.moveTo(cx - 9, y - 20); g.lineTo(cx + 9, y - 20); g.lineTo(cx, y - 9); g.fill();
    const label = c.hatch!.spec.label;
    const h = 25;
    const w = flapWidth(label, h);
    const fit = Math.min(1, (c.w - 10) / w);
    g.save();
    g.translate(cx - (w * fit) / 2, y - 128);
    g.scale(fit, 1);
    g.fillStyle = 'rgba(5,7,18,.82)';
    g.fillRect(-5, -5, w + 9, h + 10);
    drawFlaps(g, label, 0, 0, h, 9, over ? '#FFFFFF' : C.blueHot, '', this.scale);
    g.restore();
    g.fillStyle = C.blueHot;
    const s = c.hatch!.spec.stake;
    for (let i = 0; i < s; i++) { g.beginPath(); g.arc(cx + (i - (s - 1) / 2) * 11, y - 88, 3, 0, 7); g.fill(); }
  }

  /** A notification: small, bright, and exactly where your feet are going. */
  private ping(g: G, x: number, roof: number, icon: number, time: number): void {
    const buzz = Math.sin(time * 46) * (Math.sin(time * 5 + x * 0.01) > 0.2 ? 1.5 : 0);
    const y = roof - 21;
    g.save();
    g.translate(x + buzz, y);
    g.globalAlpha = 0.25;
    g.strokeStyle = C.paper;
    g.lineWidth = 2;
    const ring = (time * 1.6 + icon * 0.3) % 1;
    g.globalAlpha = 0.4 * (1 - ring);
    g.beginPath(); g.arc(0, 0, 17 + ring * 20, 0, 7); g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = C.paper;
    g.beginPath(); g.roundRect(-17, -16, 34, 30, 9); g.fill();
    g.beginPath(); g.moveTo(-8, 12); g.lineTo(-11, 21); g.lineTo(3, 13); g.fill();
    g.strokeStyle = g.fillStyle = '#1A1F42';
    g.lineWidth = 2.6;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    if (icon === 0) { g.moveTo(-9, -6); g.lineTo(0, 1.5); g.lineTo(9, -6); g.stroke(); g.strokeRect(-9, -7, 18, 13); }
    else if (icon === 1) { for (const dx of [-7, 0, 7]) { g.beginPath(); g.arc(dx, -1, 2.4, 0, 7); g.fill(); } }
    else if (icon === 2) { g.moveTo(-8, 4); g.quadraticCurveTo(-5, 2, -5, -3); g.quadraticCurveTo(-4, -9, 0, -9); g.quadraticCurveTo(4, -9, 5, -3); g.quadraticCurveTo(5, 2, 8, 4); g.closePath(); g.fill(); g.beginPath(); g.arc(0, 7, 2.2, 0, 7); g.fill(); }
    else { g.moveTo(0, 7); g.bezierCurveTo(-14, -3, -6, -12, 0, -5); g.bezierCurveTo(6, -12, 14, -3, 0, 7); g.fill(); }
    g.restore();
  }

  private cached(key: string, w: number, h: number, draw: (g: G) => void): HTMLCanvasElement {
    let c = this.sprites.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = Math.ceil(w * this.scale);
    c.height = Math.ceil(h * this.scale);
    const g = c.getContext('2d')!;
    g.scale(c.width / w, c.height / h);
    draw(g);
    this.sprites.set(key, c);
    return c;
  }

  /** The feed: endless, smooth, and always underneath you. */
  reel(g: G, f: TrainFrame, roof: number, scroll: number, titles: string[], active: number): void {
    const w = 268;
    const off = -(((scroll % (w * 24)) + w * 24) % w);
    const base = Math.floor(scroll / w);
    const t = (performance.now() - this.videoStart) / 1000;
    const body = this.cached('reel', w, 122, (c) => {
      const grad = c.createLinearGradient(0, 2, 0, 102);
      grad.addColorStop(0, '#3A1E6B');
      grad.addColorStop(1, '#170D36');
      c.fillStyle = '#080614';
      c.fillRect(0, 90, w, 14);
      c.fillStyle = grad;
      c.beginPath(); c.roundRect(2, 2, w - 4, 94, 10); c.fill();
      c.fillStyle = C.violet;
      c.fillRect(6, 1, w - 12, 3);
      c.translate(0, 2);
      wheels(c, [34, 58, w - 58, w - 34], 9);
    });
    for (let i = -1; off + i * w < f.right + w; i++) {
      const x = off + i * w;
      const n = base + i;
      g.drawImage(body, x, roof - 2, w, 122);
      for (let k = 0; k < 3; k++) this.video(g, x + 14 + k * 44, roof + 12, n * 3 + k, t, active);
      const title = titles[((n % titles.length) + titles.length) % titles.length]!;
      g.drawImage(this.cached(`t:${title}`, 114, 72, (c) => {
        c.fillStyle = C.violetHot;
        c.font = font(21, 700);
        c.textBaseline = 'middle';
        const lines = [''];
        for (const word of title.split(' ')) {
          const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
          if (c.measureText(next).width > 108 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next;
        }
        const step = lines.length > 3 ? 17 : 21;
        if (lines.length > 3) c.font = font(17, 700);
        lines.slice(0, 4).forEach((l, k) => c.fillText(l, 0, 12 + k * step, 112));
      }), x + 150, roof + 14, 114, 72);
    }
  }

  private shot(m: number, phase: number): HTMLCanvasElement {
    return this.cached(`v:${m}:${phase}`, VIDEO_W, VIDEO_H, (g) => {
      const grad = g.createLinearGradient(0, 0, VIDEO_W, VIDEO_H);
      grad.addColorStop(0, ['#D9B8FF', '#7A3DE0', '#B77BFF', '#F0DDFF', '#8F55F2'][m]!);
      grad.addColorStop(1, ['#7A3DE0', '#2C1460', '#5B27B0', '#A45CFF', '#3A1A80'][m]!);
      g.fillStyle = grad;
      g.fillRect(0, 0, VIDEO_W, VIDEO_H);
      g.fillStyle = 'rgba(24,10,54,.72)';
      const bob = Math.sin((phase / 6) * Math.PI * 2) * 3;
      if (m < 3) {
        g.beginPath(); g.arc(VIDEO_W / 2 + bob * 0.4, 26 + bob, 7, 0, 7); g.fill();
        g.beginPath(); g.ellipse(VIDEO_W / 2, 55, 13, 22, 0, Math.PI, 0); g.fill();
      } else for (let k = 0; k < 4; k++) g.fillRect(6 + k * 7, 50 - Math.abs(Math.sin((phase / 6) * Math.PI + k)) * 24, 4.5, 40);
    });
  }

  private video(g: G, x: number, y: number, seed: number, t: number, active: number): void {
    const every = 1.6 + (((seed * 13) % 7) + 7) % 7 * 0.25;
    const shot = Math.floor(t / every + seed);
    const slide = Math.min(1, ((t / every + seed) % 1) * 7);
    const phase = Math.floor(((t * 1.1 + seed * 0.37) % 1 + 1) % 1 * 6);
    const pick = (s: number) => this.shot(((s % 5) + 5) % 5, phase);
    const up = Math.round(slide * VIDEO_H);
    if (up < VIDEO_H) {
      const old = pick(shot - 1);
      const k = old.height / VIDEO_H;
      g.drawImage(old, 0, up * k, old.width, (VIDEO_H - up) * k, x, y, VIDEO_W, VIDEO_H - up);
    }
    const now = pick(shot);
    if (up > 0) g.drawImage(now, 0, 0, now.width, (up * now.height) / VIDEO_H, x, y + VIDEO_H - up, VIDEO_W, up);
    g.fillStyle = 'rgba(255,255,255,.8)';
    g.fillRect(x + 4, y + VIDEO_H - 5, (VIDEO_W - 8) * ((t / every) % 1), 1.6);
    const hot = active > 0.5;
    g.drawImage(this.cached(`frame:${hot}`, VIDEO_W + 4, VIDEO_H + 4, (c) => {
      // Rounds the corners off by painting the train back over them.
      c.fillStyle = '#2C1756';
      c.beginPath(); c.rect(1, 1, VIDEO_W + 2, VIDEO_H + 2); c.roundRect(2, 2, VIDEO_W, VIDEO_H, 6); c.fill('evenodd');
      c.strokeStyle = rgba(C.violetHot, hot ? 0.85 : 0.35);
      c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(2, 2, VIDEO_W, VIDEO_H, 6); c.stroke();
    }), x - 2, y - 2, VIDEO_W + 4, VIDEO_H + 4);
  }
}
