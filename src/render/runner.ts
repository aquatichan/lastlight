import type { Scarf } from './palette.js';
import { mix } from './palette.js';

type G = CanvasRenderingContext2D;
export type Pose = 'run' | 'up' | 'fall' | 'float' | 'dive' | 'trip' | 'sit';

const RIM = '#EDE6DA';
const INK = '#080A1A';

interface P { x: number; y: number; px: number; py: number }

/** A small silhouette with a long scarf. The scarf is the speedometer. */
export class Runner {
  private rope: P[] = [];
  private squash = 0;
  private squashV = 0;
  private lean = 0;
  constructor() { this.reset(0, 0); }

  reset(x: number, y: number): void { this.rope = Array.from({ length: 19 }, (_, i) => ({ x: x - i * 7, y, px: x - i * 7, py: y })); }
  impact(v: number): void { this.squashV += v; }

  update(dt: number, x: number, y: number, wind: number, vy: number, time: number, pose: Pose): void {
    this.squashV += (-this.squash * 520 - this.squashV * 26) * dt;
    this.squash += this.squashV * dt;
    const want = pose === 'run' ? 0.16 : pose === 'dive' ? 0.9 : pose === 'trip' ? 0.62 : pose === 'up' ? 0.08 : 0;
    this.lean += (want - this.lean) * Math.min(1, dt * 14);
    const h = Math.min(dt, 1 / 40);
    const gust = Math.sin(time * 7) * 260 + Math.sin(time * 17.3) * 150;
    const nx = x + 4 + this.lean * 14;
    const ny = y - 41 + this.lean * 12;
    this.rope.forEach((p, i) => {
      if (i === 0) { p.px = p.x = nx; p.py = p.y = ny; return; }
      const vx = (p.x - p.px) * 0.93;
      const vyy = (p.y - p.py) * 0.93;
      p.px = p.x;
      p.py = p.y;
      p.x += vx - wind * h * h * 3.1;
      p.y += vyy + (330 + gust * (i / 12) - vy * 0.5) * h * h;
    });
    for (let k = 0; k < 6; k++) {
      for (let i = 1; i < this.rope.length; i++) {
        const a = this.rope[i - 1]!;
        const b = this.rope[i]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 1;
        const off = (d - 6.6) / d;
        if (i === 1) { b.x -= dx * off; b.y -= dy * off; } else { a.x += dx * off * 0.5; a.y += dy * off * 0.5; b.x -= dx * off * 0.5; b.y -= dy * off * 0.5; }
      }
      this.rope[0]!.x = nx;
      this.rope[0]!.y = ny;
    }
  }

  private scarf(g: G, s: Scarf): void {
    const r = this.rope;
    const n = r.length;
    const up: [number, number][] = [];
    const down: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = r[Math.max(0, i - 1)]!;
      const b = r[Math.min(n - 1, i + 1)]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const w = 3.2 + Math.sin((i / n) * Math.PI) * 2.2 + Math.sin(i * 0.9) * 0.5;
      const ox = (-(b.y - a.y) / d) * w;
      const oy = ((b.x - a.x) / d) * w;
      up.push([r[i]!.x + ox, r[i]!.y + oy]);
      down.push([r[i]!.x - ox, r[i]!.y - oy]);
    }
    const end = r[n - 1]!;
    const grad = g.createLinearGradient(r[0]!.x, r[0]!.y, end.x, end.y + 0.01);
    grad.addColorStop(0, s.color);
    grad.addColorStop(1, s.tip);
    g.fillStyle = grad;
    g.beginPath();
    const curve = (pts: [number, number][]) => {
      for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i]![0], pts[i]![1], (pts[i]![0] + pts[i + 1]![0]) / 2, (pts[i]![1] + pts[i + 1]![1]) / 2);
      g.lineTo(pts.at(-1)![0], pts.at(-1)![1]);
    };
    g.moveTo(up[0]![0], up[0]![1]);
    curve(up);
    down.reverse();
    g.lineTo(down[0]![0], down[0]![1]);
    curve(down);
    g.closePath();
    g.fill();
    g.strokeStyle = mix(s.color, '#5A2A10', 0.4);
    g.lineWidth = 0.8;
    g.globalAlpha = 0.5;
    g.stroke();
    g.globalAlpha = 1;
  }

  draw(g: G, x: number, y: number, pose: Pose, phase: number, scarf: Scarf, glow: HTMLCanvasElement, glowA = 0.3): void {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = glowA;
    g.drawImage(glow, x - 80, y - 106, 160, 160);
    g.restore();
    this.scarf(g, scarf);

    g.save();
    g.translate(x, y);
    const sq = Math.max(-0.3, Math.min(0.3, this.squash));
    g.scale(1 + sq * 0.7, 1 - sq);
    g.lineCap = g.lineJoin = 'round';

    const sit = pose === 'sit';
    const bob = pose === 'run' ? Math.abs(Math.sin(phase)) * 3 : 0;
    const hip = { x: 0, y: (sit ? -7 : -23) - bob };
    const neck = { x: hip.x + Math.sin(this.lean) * 19, y: hip.y - Math.cos(this.lean) * 18 };
    const seg = (a: { x: number; y: number }, ang: number, len: number) => ({ x: a.x + Math.sin(ang) * len, y: a.y + Math.cos(ang) * len });
    const limbs: [number, { x: number; y: number }[]][] = [];
    const leg = (th: number, kn: number) => { const k = seg(hip, th, 12); return [hip, k, seg(k, th - kn, 12.5)]; };
    const arm = (th: number, el: number) => { const s = { x: neck.x - 1, y: neck.y + 3 }; const e = seg(s, th, 9); return [s, e, seg(e, th + el, 9)]; };
    if (sit) limbs.push([5.4, [hip, { x: 13, y: -8 }, { x: 15, y: 5 }]], [5.4, [hip, { x: 11, y: -7 }, { x: 11, y: 6 }]], [4.2, [{ x: neck.x, y: neck.y + 3 }, { x: -7, y: -12 }, { x: -9, y: -1 }]]);
    else if (pose === 'run' || pose === 'trip') {
      const amp = pose === 'trip' ? 0.6 : 1;
      for (const o of [0, Math.PI]) {
        const c = Math.sin(phase + o);
        limbs.push([5.4, leg(c * 0.95 * amp + 0.12, Math.max(0.12, Math.cos(phase + o) * 1.35 + 0.35))]);
        limbs.push([4.2, arm(pose === 'trip' ? 1.7 + c * 0.6 : -c * 1.05, 1.35)]);
      }
    } else if (pose === 'up') limbs.push([5.4, leg(1.25, 1.75)], [5.4, leg(-0.35, 0.5)], [4.2, arm(2.3, 0.4)], [4.2, arm(-0.9, 0.9)]);
    else if (pose === 'dive') limbs.push([5.4, leg(-0.75, 0.2)], [5.4, leg(-0.98, 0.3)], [4.2, arm(0.9, 0.1)], [4.2, arm(0.65, 0.1)]);
    else if (pose === 'float') limbs.push([5.4, leg(0.35, 0.7)], [5.4, leg(-0.1, 0.65)], [4.2, arm(2.75, 0.2)], [4.2, arm(-2.75, -0.2)]);
    else limbs.push([5.4, leg(0.7, 0.9)], [5.4, leg(-0.4, 0.6)], [4.2, arm(2.1, 0.3)], [4.2, arm(-1.8, -0.3)]);

    const line = (pts: { x: number; y: number }[], w: number) => { g.lineWidth = w; g.beginPath(); pts.forEach((p) => g.lineTo(p.x, p.y)); g.stroke(); };
    const pack = { x: (hip.x + neck.x) / 2 - 7, y: (hip.y + neck.y) / 2 - 1 };
    const head = { x: neck.x + 2.5 + this.lean * 2, y: neck.y - 8 };
    for (const [color, grow] of [[RIM, 3], [INK, 0]] as const) {
      g.strokeStyle = g.fillStyle = color;
      for (const [w, pts] of limbs) line(pts, w + grow);
      line([hip, neck], 10 + grow);
      g.save();
      g.translate(pack.x, pack.y);
      g.rotate(this.lean);
      g.beginPath(); g.roundRect(-6 - grow / 2, -9 - grow / 2, 11 + grow, 17 + grow, 4); g.fill();
      g.restore();
      g.beginPath(); g.arc(head.x, head.y, 7.4 + grow / 2, 0, 7); g.fill();
    }
    // one bright ear cup, so the head reads as a person listening
    g.fillStyle = RIM;
    g.beginPath(); g.ellipse(head.x - 1.4, head.y + 0.8, 2.3, 3.1, 0, 0, 7); g.fill();
    // scarf knot
    g.strokeStyle = scarf.color;
    line([{ x: neck.x - 4, y: neck.y + 0.5 }, { x: neck.x + 5, y: neck.y + 1.5 }], 5.6);
    g.restore();
  }
}
