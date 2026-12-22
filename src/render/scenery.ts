import { makeRng } from '../../shared/rng.js';
import { C, mix, rgba } from './palette.js';
import { NIGHT_MIN, NIGHT_START, clamp, lerp, smooth } from '../sim/tuning.js';

type G = CanvasRenderingContext2D;
export interface View { w: number; h: number; top: number; bottom: number }

export const HORIZON = 408;
const TILE = 1800;
const BRIDGE_LIFT = 128;
const COAST_LIFT = 104;

interface Layer { img: HTMLCanvasElement; y: number; h: number; speed: number; lift: number }

function layer(h: number, y: number, speed: number, lift: number, scale: number, draw: (g: G) => void): Layer {
  const img = document.createElement('canvas');
  img.width = Math.round(TILE * scale);
  img.height = Math.round(h * scale);
  const g = img.getContext('2d')!;
  g.scale(img.width / TILE, img.height / h);
  draw(g);
  return { img, y, h, speed, lift };
}

const poly = (g: G, pts: number[]) => {
  g.beginPath();
  for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!);
  g.closePath();
  g.fill();
};

/* ---------- city ---------- */

function towers(seed: number, h: number, body: string, edge: string, glow: string, minH: number, maxH: number, minW: number, maxW: number, lit: number, cell: number) {
  return (g: G) => {
    const r = makeRng(seed);
    for (let x = -10; x < TILE; ) {
      const w = lerp(minW, maxW, r());
      const bh = lerp(minH, maxH, Math.pow(r(), 1.5));
      const bw = Math.min(w, TILE - x);
      const top = h - bh;
      const grad = g.createLinearGradient(0, top, 0, h);
      grad.addColorStop(0, body);
      grad.addColorStop(1, edge);
      g.fillStyle = grad;
      g.fillRect(x, top, bw, bh);
      const kind = r();
      if (kind < 0.25) { g.fillRect(x + bw * 0.2, top - 22, bw * 0.6, 22); g.fillRect(x + bw * 0.36, top - 40, bw * 0.28, 20); }
      else if (kind < 0.42) poly(g, [x, top, x + bw * 0.5, top - 34, x + bw, top]);
      else if (kind < 0.6) { g.fillRect(x + bw * 0.5 - 1.5, top - 54, 3, 54); g.fillRect(x + bw * 0.5 - 7, top - 30, 14, 2); }
      g.fillStyle = rgba(C.haze, 0.18);
      g.fillRect(x, top, bw, 1.5);
      // Lit in clusters: people keep whole floors awake, not random windows.
      for (let wy = top + cell; wy < h - cell; wy += cell * 1.55) {
        const floor = r() < lit * 1.6;
        for (let wx = x + cell * 0.8; wx < x + bw - cell; wx += cell * 1.25) {
          if (r() > (floor ? 0.5 : lit * 0.25)) continue;
          g.fillStyle = rgba(glow, 0.2 + r() * 0.5);
          g.fillRect(wx, wy, cell * 0.55, cell * 0.72);
        }
      }
      x += w + (r() < 0.2 ? 12 * r() : 0);
    }
  };
}

function rooftops(g: G): void {
  const r = makeRng(91);
  const h = 330;
  for (let x = 0; x < TILE; ) {
    const w = Math.min(150 + r() * 190, TILE - x);
    const top = h - 120 - r() * 90;
    g.fillStyle = '#0C1029';
    g.fillRect(x, top, w - 4, h - top);
    g.fillStyle = '#1A2148';
    g.fillRect(x - 3, top - 7, w + 2, 8);
    g.fillStyle = '#0C1029';
    const kind = r();
    if (kind < 0.36) {
      // water tower
      const tx = x + w * 0.5;
      g.fillRect(tx - 24, top - 66, 48, 46);
      poly(g, [tx - 28, top - 66, tx, top - 90, tx + 28, top - 66]);
      for (const dx of [-20, -2, 16]) g.fillRect(tx + dx, top - 22, 4, 18);
      g.fillStyle = rgba(C.haze, 0.3);
      g.fillRect(tx - 24, top - 66, 2, 46);
      for (let k = 0; k < 3; k++) g.fillRect(tx - 24, top - 56 + k * 14, 48, 1);
    } else if (kind < 0.62) {
      // stair house, aerials, one lamp left on
      g.fillRect(x + w * 0.2, top - 40, 56, 40);
      g.fillRect(x + w * 0.7, top - 74, 2.5, 74);
      for (let k = 0; k < 4; k++) g.fillRect(x + w * 0.7 - 13 + k * 1.5, top - 70 + k * 9, 28 - k * 3, 1.8);
      g.fillStyle = rgba(C.paper, 0.5);
      g.fillRect(x + w * 0.2 + 20, top - 29, 13, 20);
    } else if (kind < 0.84) {
      // washing line nobody took in
      g.strokeStyle = '#0C1029';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(x + 20, top); g.lineTo(x + 20, top - 46);
      g.moveTo(x + w - 34, top); g.lineTo(x + w - 34, top - 46);
      g.moveTo(x + 20, top - 44); g.quadraticCurveTo(x + w / 2, top - 30, x + w - 34, top - 44);
      g.stroke();
      for (let k = 0; k < 5; k++) g.fillRect(x + 36 + k * ((w - 90) / 5), top - 38, 15, 17 + (k % 3) * 5);
    } else {
      for (let k = 0; k < 3; k++) { g.fillRect(x + 22 + k * 42, top - 24, 32, 24); g.fillStyle = '#161C3E'; g.fillRect(x + 26 + k * 42, top - 19, 24, 3); g.fillStyle = '#0C1029'; }
    }
    for (let wy = top + 26; wy < h; wy += 34) {
      for (let wx = x + 16; wx < x + w - 24; wx += 30) {
        if (r() > 0.16) continue;
        g.fillStyle = rgba(r() < 0.7 ? '#C9CEEA' : C.paper, 0.28 + r() * 0.35);
        g.fillRect(wx, wy, 13, 18);
      }
    }
    x += w;
  }
}

/* ---------- coast ---------- */

/** Ridge lines built from whole harmonics so the tile wraps cleanly. */
const ridge = (seed: number, base: number, amp: number) => {
  const r = makeRng(seed);
  const waves = Array.from({ length: 6 }, (_, i) => ({ k: i + 1, a: (amp / (i + 1.2)) * (0.5 + r()), p: r() * Math.PI * 2 }));
  return (x: number) => base + waves.reduce((s, w) => s + Math.sin((x / TILE) * Math.PI * 2 * w.k + w.p) * w.a, 0);
};

function hills(seed: number, h: number, base: number, amp: number, top: string, foot: string, pines: number) {
  return (g: G) => {
    const f = ridge(seed, base, amp);
    const grad = g.createLinearGradient(0, base - amp * 1.6, 0, h);
    grad.addColorStop(0, top);
    grad.addColorStop(1, foot);
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= TILE; x += 6) g.lineTo(x, f(x));
    g.lineTo(TILE, h);
    g.fill();
    g.strokeStyle = rgba(C.coral, 0.16);
    g.lineWidth = 1.5;
    g.beginPath();
    for (let x = 0; x <= TILE; x += 6) g.lineTo(x, f(x));
    g.stroke();
    const r = makeRng(seed + 5);
    g.fillStyle = top;
    for (let i = 0; i < pines; i++) {
      const x = 30 + r() * (TILE - 60);
      if (Math.sin((x / TILE) * Math.PI * 6 + seed) < -0.1) continue;
      const s = 16 + r() * 34;
      const y = f(x) + 5;
      for (let k = 0; k < 3; k++) poly(g, [x - s * (0.32 - k * 0.07), y - s * k * 0.34, x, y - s * (0.62 + k * 0.3), x + s * (0.32 - k * 0.07), y - s * k * 0.34]);
    }
  };
}

/* ---------- sky ---------- */

/** [clock minute, zenith, middle, horizon] */
const SKY: readonly [number, string, string, string][] = [
  [0, '#080A1B', '#141A3C', '#2B3468'],
  [120, '#060818', '#10183A', '#22376A'],
  [240, '#070A1E', '#172450', '#36477E'],
  [310, '#141637', '#40386C', '#9A5F7C'],
  [350, '#262650', '#83517A', '#F08F70'],
  [372, '#3B3E70', '#C06E7E', '#FFC08A'],
];

export function skyAt(minute: number): [string, string, string] {
  let i = 1;
  while (i < SKY.length - 1 && SKY[i]![0] < minute) i++;
  const a = SKY[i - 1]!;
  const b = SKY[i]!;
  const t = clamp((minute - a[0]) / (b[0] - a[0]));
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
}

export class Scenery {
  private city: Layer[];
  private shore: Layer;
  private coast: Layer[];
  private stars: { x: number; y: number; r: number; p: number }[];
  private cloud: HTMLCanvasElement;
  private moonFace: HTMLCanvasElement;
  private glow: HTMLCanvasElement;

  constructor(scale: number) {
    const s = Math.min(1.6, scale);
    this.city = [
      layer(330, HORIZON - 300, 0.045, 0.1, s * 0.8, towers(7, 330, '#222A56', '#2B3468', '#AEB6E0', 60, 290, 50, 120, 0.16, 7)),
      layer(400, HORIZON - 340, 0.13, 0.2, s, towers(23, 400, '#141A3D', '#1C2450', '#D8D6E6', 90, 370, 70, 170, 0.22, 10)),
      layer(330, HORIZON - 228, 0.34, 0.42, s, rooftops),
    ];
    this.shore = layer(120, HORIZON - 112, 0.03, 0.1, s, towers(41, 120, '#1B2350', '#222D5E', '#DCE0F6', 8, 96, 22, 70, 0.3, 5));
    this.coast = [
      layer(200, HORIZON - 176, 0.03, 0.1, s * 0.8, hills(3, 200, 150, 40, '#3A3A6E', '#4B4478', 0)),
      layer(300, HORIZON - 130, 0.12, 0.2, s, hills(8, 300, 196, 74, '#232552', '#24264F', 110)),
      layer(230, HORIZON - 62, 0.36, 0.42, s, hills(17, 230, 118, 40, '#10132E', '#0C0F26', 150)),
    ];
    const r = makeRng(4);
    this.stars = Array.from({ length: 150 }, () => ({ x: r(), y: Math.pow(r(), 1.4), r: 0.5 + r() * r() * 1.6, p: r() * 6 }));
    this.cloud = this.makeCloud();
    this.glow = this.makeGlow();
    this.moonFace = this.makeMoon(scale);
  }

  private makeGlow(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(255,255,255,.55)');
    grad.addColorStop(0.3, 'rgba(255,255,255,.18)');
    grad.addColorStop(0.65, 'rgba(255,255,255,.05)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    return c;
  }

  private makeCloud(): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 200;
    const g = c.getContext('2d')!;
    const r = makeRng(66);
    for (let i = 0; i < 90; i++) {
      const x = 110 + r() * 804;
      const y = 60 + r() * 80;
      const rad = 28 + r() * 72;
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, rad);
      grad.addColorStop(0, 'rgba(150,160,215,.09)');
      grad.addColorStop(1, 'rgba(150,160,215,0)');
      g.save();
      g.translate(x, y);
      g.scale(1.5, 0.42);
      g.fillStyle = grad;
      g.fillRect(-rad, -rad, rad * 2, rad * 2);
      g.restore();
    }
    return c;
  }

  private makeMoon(scale: number): HTMLCanvasElement {
    const R = 100;
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(R * 2.1 * Math.max(1.5, scale));
    const g = c.getContext('2d')!;
    g.scale(c.width / (R * 2.1), c.width / (R * 2.1));
    g.translate(R * 1.05, R * 1.05);
    const face = g.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    face.addColorStop(0, '#FFFBEF');
    face.addColorStop(0.7, '#EFE6D3');
    face.addColorStop(1, '#CFC6C0');
    g.fillStyle = face;
    g.beginPath();
    g.arc(0, 0, R, 0, 7);
    g.fill();
    g.save();
    g.clip();
    const r = makeRng(19);
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.3;
      const d = Math.sqrt(r()) * R * 0.92;
      g.fillStyle = `rgba(120,116,140,${0.05 + r() * 0.09})`;
      g.beginPath();
      g.ellipse(Math.cos(a) * d, Math.sin(a) * d, 6 + r() * 25, 5 + r() * 20, r() * 3, 0, 7);
      g.fill();
    }
    g.restore();
    g.strokeStyle = '#3A3E63';
    for (let i = 0; i < 60; i++) {
      const big = i % 5 === 0;
      const quarter = i % 15 === 0;
      const a = (i / 60) * Math.PI * 2;
      g.lineWidth = quarter ? 5 : big ? 3 : 1;
      const r0 = R * (quarter ? 0.76 : big ? 0.82 : 0.88);
      g.beginPath();
      g.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0);
      g.lineTo(Math.sin(a) * R * 0.92, -Math.cos(a) * R * 0.92);
      g.stroke();
    }
    return c;
  }

  private tile(g: G, l: Layer, dist: number, v: View, pan: number): void {
    let x = -((dist * l.speed) % TILE);
    for (; x < v.w; x += TILE) g.drawImage(l.img, x, l.y - pan * l.lift, TILE + 0.5, l.h);
  }

  /** `pan` is how far the camera has risen; distant things barely move with it. */
  sky(g: G, v: View, minute: number, time: number, moon: { x: number; y: number; r: number }): void {
    const [a, b, c] = skyAt(minute);
    const grad = g.createLinearGradient(0, v.top, 0, HORIZON + 30);
    grad.addColorStop(0, a);
    grad.addColorStop(0.55, b);
    grad.addColorStop(1, c);
    g.fillStyle = grad;
    g.fillRect(0, v.top, v.w, v.h);

    const dawn = smooth((minute - 285) / 70);
    if (dawn < 1) {
      g.fillStyle = C.paper;
      for (const s of this.stars) {
        g.globalAlpha = (0.3 + 0.4 * Math.sin(time * 1.3 + s.p) ** 2) * (1 - dawn);
        g.fillRect(s.x * v.w, v.top + s.y * (HORIZON - v.top - 120), s.r, s.r);
      }
      g.globalAlpha = 1;
    }
    this.moon(g, moon.x, moon.y, moon.r, minute, 1 - dawn * 0.6);
    for (let i = 0; i < 3; i++) {
      const w = 900 + i * 260;
      const x = ((i * 640 - time * (9 + i * 5)) % (v.w + w) + v.w + w) % (v.w + w) - w;
      g.globalAlpha = 0.95;
      g.drawImage(this.cloud, x, v.top + (HORIZON - v.top) * (0.12 + i * 0.2), w, 150 + i * 30);
    }
    g.globalAlpha = 1;
  }

  private moon(g: G, x: number, y: number, r: number, minute: number, alpha: number): void {
    g.save();
    g.globalAlpha = alpha * 0.8;
    g.drawImage(this.glow, x - r * 4, y - r * 4, r * 8, r * 8);
    g.globalAlpha = alpha;
    g.drawImage(this.moonFace, x - r * 1.05, y - r * 1.05, r * 2.1, r * 2.1);
    const at = (NIGHT_START + minute) % 720;
    g.strokeStyle = '#20244A';
    g.lineCap = 'round';
    const hand = (turn: number, len: number, w: number) => {
      const t = turn * Math.PI * 2;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x - Math.sin(t) * r * 0.12, y + Math.cos(t) * r * 0.12);
      g.lineTo(x + Math.sin(t) * len, y - Math.cos(t) * len);
      g.stroke();
    };
    hand(at / 720, r * 0.5, r * 0.085);
    hand((at % 60) / 60, r * 0.76, r * 0.05);
    g.fillStyle = '#20244A';
    g.beginPath();
    g.arc(x, y, r * 0.07, 0, 7);
    g.fill();
    g.restore();
  }

  place(g: G, act: number, v: View, dist: number, pan: number, minute: number, time: number, moonX: number): void {
    if (act === 0) {
      for (const l of this.city) this.tile(g, l, dist, v, pan);
      this.mist(g, v, HORIZON - 40, '#2B3468', 0.55);
      g.fillStyle = '#0B0E24';
      g.fillRect(0, HORIZON + 30, v.w, v.bottom - HORIZON);
    } else if (act === 1) {
      // Open water: the far shore sits high so the crossing reads above the trains.
      g.save();
      g.translate(0, -BRIDGE_LIFT);
      this.water(g, { ...v, bottom: v.bottom + BRIDGE_LIFT }, minute, time, moonX, dist);
      this.reflect(g, this.shore, dist, v, pan, 0.2);
      this.tile(g, this.shore, dist, v, pan);
      this.mist(g, v, HORIZON - 58, '#3F5290', 0.5);
      g.fillStyle = 'rgba(190,206,255,.34)';
      g.fillRect(0, HORIZON + 1 - pan * 0.1, v.w, 1.4);
      this.boats(g, v, dist, time);
      g.restore();
      this.bridge(g, v, dist, pan);
    } else {
      g.save();
      g.translate(0, -COAST_LIFT);
      this.sun(g, v, minute);
      this.tile(g, this.coast[0]!, dist, v, pan);
      this.mist(g, v, HORIZON - 70, skyAt(minute)[2], 0.45);
      this.water(g, { ...v, bottom: v.bottom + COAST_LIFT }, minute, time, v.w * 0.42, dist);
      this.tile(g, this.coast[1]!, dist, v, pan);
      this.lighthouse(g, v, dist, pan, time, minute);
      this.mist(g, v, HORIZON - 10, skyAt(minute)[2], 0.3);
      g.restore();
      this.gulls(g, v, time, minute);
      this.tile(g, this.coast[2]!, dist, v, pan);
      g.fillStyle = '#0C0F26';
      g.fillRect(0, HORIZON + 165, v.w, v.bottom - HORIZON);
    }
  }

  private mist(g: G, v: View, y: number, color: string, a: number): void {
    const grad = g.createLinearGradient(0, y - 70, 0, y + 90);
    grad.addColorStop(0, rgba(color, 0));
    grad.addColorStop(0.6, rgba(color, a));
    grad.addColorStop(1, rgba(color, 0));
    g.fillStyle = grad;
    g.fillRect(0, y - 70, v.w, 160);
  }

  private reflect(g: G, l: Layer, dist: number, v: View, pan: number, a: number): void {
    const foot = l.y - pan * l.lift + l.h;
    g.save();
    g.globalAlpha = a;
    g.translate(0, foot * 2);
    g.scale(1, -1);
    let x = -((dist * l.speed) % TILE);
    for (; x < v.w; x += TILE) g.drawImage(l.img, x, foot - l.h * 0.9, TILE, l.h * 0.9);
    g.restore();
  }

  private water(g: G, v: View, minute: number, time: number, glint: number, dist: number): void {
    const [, mid, low] = skyAt(minute);
    const y0 = HORIZON + 2;
    const grad = g.createLinearGradient(0, y0, 0, v.bottom);
    grad.addColorStop(0, mix(low, mid, 0.35));
    grad.addColorStop(0.35, mix(mid, C.deep, 0.35));
    grad.addColorStop(1, C.deep);
    g.fillStyle = grad;
    g.fillRect(0, y0, v.w, v.bottom - y0);
    const dawn = smooth((minute - 285) / 70);
    // Broken light on the swell, widening toward us.
    g.fillStyle = mix(C.paper, '#FFC08A', dawn);
    for (let i = 0; i < 46; i++) {
      const d = i / 46;
      const y = y0 + 4 + d * d * (v.bottom - y0);
      const wob = Math.sin(time * 1.7 + i * 2.1) * 0.5 + 0.5;
      const w = (16 + d * 130) * (0.45 + wob * 0.8);
      const off = Math.sin(time * 0.9 + i * 1.7) * (8 + d * 40);
      g.globalAlpha = (0.34 + 0.4 * wob) * (1 - d * 0.55);
      g.fillRect(glint - w / 2 + off, y, w, 1.2 + d * 3);
    }
    g.fillStyle = mix('#8FA0D8', '#FFD0B0', dawn);
    for (let i = 0; i < 60; i++) {
      const d = ((i * 37) % 60) / 60;
      const y = y0 + 3 + d * d * (v.bottom - y0);
      const span = v.w + 200;
      const x = (((i * 211.7 - dist * (0.03 + d * 0.5)) % span) + span) % span - 100;
      g.globalAlpha = 0.07 + 0.1 * Math.abs(Math.sin(time + i));
      g.fillRect(x, y, 26 + d * 110, 1 + d * 1.6);
    }
    g.globalAlpha = 1;
  }

  private boats(g: G, v: View, dist: number, time: number): void {
    for (let i = 0; i < 3; i++) {
      const span = v.w + 500;
      const x = (((i * 517 - dist * (0.07 + i * 0.03)) % span) + span) % span - 200;
      const y = HORIZON + 10 + i * 9 + Math.sin(time * 1.2 + i) * 1.2;
      g.fillStyle = '#0B1028';
      poly(g, [x, y, x + 46, y, x + 39, y + 9, x + 8, y + 9]);
      g.fillRect(x + 14, y - 11, 15, 11);
      g.fillRect(x + 30, y - 25, 1.6, 25);
      g.fillStyle = C.paper;
      g.fillRect(x + 29.4, y - 27, 3, 3);
      g.globalAlpha = 0.3;
      for (let k = 0; k < 5; k++) g.fillRect(x + 28 + Math.sin(time * 3 + k * 2) * 2.4, y + 12 + k * 5, 5, 1.6);
      g.globalAlpha = 1;
    }
  }

  private bridge(g: G, v: View, dist: number, pan: number): void {
    const span = 1240;
    const off = -((dist * 0.62) % span);
    const deck = 402 - pan * 0.75;
    const top = -36 - pan * 0.7;
    const body = '#0C1230';
    const rim = '#36457F';
    for (let x = off - span; x < v.w + span; x += span) {
      const sagY = deck - 34;
      const cable = (t: number) => top + 26 + (sagY - top - 26) * (1 - (2 * t - 1) ** 2);
      g.strokeStyle = rim;
      g.lineWidth = 1.2;
      g.globalAlpha = 0.65;
      g.beginPath();
      for (let k = 1; k < 26; k++) { const t = k / 26; g.moveTo(x + t * span, cable(t)); g.lineTo(x + t * span, deck); }
      g.stroke();
      g.globalAlpha = 1;
      for (const [w, col, dy] of [[7, body, 0], [1.6, rim, -3]] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        g.beginPath();
        for (let k = 0; k <= 30; k++) g.lineTo(x + (k / 30) * span, cable(k / 30) + dy);
        g.stroke();
      }
      // tower
      for (const dx of [-36, 18]) {
        g.fillStyle = body;
        g.fillRect(x + dx, top, 18, v.bottom - top);
        g.fillStyle = rim;
        g.fillRect(x + dx, top, 1.8, v.bottom - top);
      }
      g.fillStyle = body;
      for (const y of [top + 8, top + 118, top + 238]) g.fillRect(x - 30, y, 60, 16);
      g.strokeStyle = body;
      g.lineWidth = 6;
      g.beginPath();
      for (const y of [top + 24, top + 134]) { g.moveTo(x - 20, y); g.lineTo(x + 20, y + 94); g.moveTo(x + 20, y); g.lineTo(x - 20, y + 94); }
      g.stroke();
      g.fillStyle = C.paper;
      g.fillRect(x - 2, top - 8, 4, 8);
      g.globalAlpha = 0.35;
      g.drawImage(this.glow, x - 26, top - 32, 52, 52);
      g.globalAlpha = 1;
    }
    g.fillStyle = body;
    g.fillRect(0, deck, v.w, 13);
    g.fillStyle = rim;
    g.fillRect(0, deck, v.w, 1.6);
  }

  private sun(g: G, v: View, minute: number): void {
    const up = smooth((minute - 318) / 54);
    if (up <= 0) return;
    const x = v.w * 0.42;
    const y = HORIZON + 26 - up * 74;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = up;
    const grad = g.createRadialGradient(x, y, 10, x, y, 520);
    grad.addColorStop(0, 'rgba(255,190,130,.75)');
    grad.addColorStop(0.2, 'rgba(255,140,110,.34)');
    grad.addColorStop(1, 'rgba(255,120,110,0)');
    g.fillStyle = grad;
    g.fillRect(x - 520, y - 520, 1040, 1040);
    g.restore();
    g.fillStyle = mix('#FF9C78', '#FFE9C4', up);
    g.beginPath();
    g.arc(x, y, 44, 0, 7);
    g.fill();
  }

  private lighthouse(g: G, v: View, dist: number, pan: number, time: number, minute: number): void {
    const span = 2300;
    const x = (((1500 - dist * 0.12) % span) + span) % span - 200;
    if (x > v.w + 500) return;
    const y = HORIZON - 14 - pan * 0.2;
    const lampY = y - 122;
    const night = 1 - smooth((minute - 330) / 40);
    // The rock it stands on, with surf at its foot.
    g.fillStyle = '#17193C';
    poly(g, [x - 92, y + 34, x - 70, y + 20, x - 44, y + 22, x - 24, y + 8, x + 20, y + 6, x + 42, y + 19, x + 70, y + 17, x + 104, y + 34]);
    g.fillStyle = 'rgba(226,230,255,.5)';
    for (let i = 0; i < 6; i++) g.fillRect(x - 100 + i * 34 + Math.sin(time * 1.3 + i) * 5, y + 33 + (i % 2) * 2, 24, 1.8);
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const turn of [0, Math.PI]) {
      const a = time * 0.8 + turn;
      const reach = Math.cos(a) * 640;
      const facing = Math.abs(Math.sin(a));
      const grad = g.createLinearGradient(x, 0, x + reach, 0);
      grad.addColorStop(0, `rgba(242,233,216,${0.36 * night})`);
      grad.addColorStop(1, 'rgba(242,233,216,0)');
      g.fillStyle = grad;
      const spread = 24 + facing * 46;
      poly(g, [x, lampY, x + reach, lampY - spread, x + reach, lampY + spread]);
    }
    g.globalAlpha = 0.9 * night;
    g.drawImage(this.glow, x - 62, lampY - 62, 124, 124);
    g.restore();
    g.fillStyle = '#1A1C44';
    poly(g, [x - 14, y + 20, x - 9, lampY + 12, x + 9, lampY + 12, x + 14, y + 20]);
    g.fillRect(x - 12, lampY + 8, 24, 5);
    g.fillRect(x - 7, lampY - 8, 14, 16);
    poly(g, [x - 10, lampY - 8, x, lampY - 22, x + 10, lampY - 8]);
    g.fillStyle = rgba(C.paper, 0.35);
    g.fillRect(x - 11, y - 42, 22, 13);
    g.fillRect(x - 10, y - 84, 20, 13);
    g.fillStyle = C.paper;
    g.fillRect(x - 5, lampY - 6, 10, 12);
  }

  private gulls(g: G, v: View, time: number, minute: number): void {
    const a = smooth((minute - 290) / 40);
    if (a <= 0) return;
    g.strokeStyle = rgba('#1A1C44', a * 0.9);
    g.lineWidth = 2.2;
    g.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const span = v.w + 200;
      const x = ((i * 90 + time * (26 + i * 2)) % span) - 100;
      const y = 120 + (i % 4) * 34 + Math.sin(time * 0.8 + i) * 12;
      const f = Math.sin(time * 6 + i * 1.4) * 5;
      g.beginPath();
      g.moveTo(x - 11, y - f);
      g.quadraticCurveTo(x - 4, y - 5, x, y);
      g.quadraticCurveTo(x + 4, y - 5, x + 11, y - f);
      g.stroke();
    }
  }
}

export const nightProgress = (minute: number) => clamp(minute / NIGHT_MIN);
