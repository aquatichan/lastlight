import { font } from './palette.js';

type G = CanvasRenderingContext2D;
interface Bit { kind: 'spark' | 'puff' | 'ticket' | 'ring'; x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; rot: number; spin: number; g: number }
interface Word { text: string; x: number; y: number; t: number; color: string; size: number }

export class Fx {
  private bits: Bit[] = [];
  private words: Word[] = [];
  private puffImg: HTMLCanvasElement;
  shake = 0;
  mute = false;
  flash = 0;
  flashColor = '#FFE0A6';
  constructor(private calm: boolean) {
    this.puffImg = document.createElement('canvas');
    this.puffImg.width = this.puffImg.height = 96;
    const g = this.puffImg.getContext('2d')!;
    const grad = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    grad.addColorStop(0, 'rgba(214,220,246,.5)');
    grad.addColorStop(0.5, 'rgba(190,198,236,.2)');
    grad.addColorStop(1, 'rgba(190,198,236,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 96, 96);
  }

  clear(): void { this.bits = []; this.words = []; this.shake = this.flash = 0; }
  hush(): void { for (const w of this.words) w.t = Math.max(w.t, 0.95); }
  kick(n: number): void { if (!this.calm) this.shake = Math.max(this.shake, n); }
  private add(b: Partial<Bit> & Pick<Bit, 'kind' | 'x' | 'y'>): void {
    if (this.bits.length > 420) this.bits.splice(0, 40);
    this.bits.push({ vx: 0, vy: 0, life: 0, max: 0.6, size: 3, color: '#fff', rot: 0, spin: 0, g: 0, ...b });
  }
  sparks(x: number, y: number, n: number, color: string, speed = 420, up = 0.6): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.9);
      this.add({ kind: 'spark', x, y, vx: Math.cos(a) * v - 120, vy: Math.sin(a) * v * 0.8 - speed * up, max: 0.35 + Math.random() * 0.5, size: 1.6 + Math.random() * 2.2, color, g: 1300 });
    }
  }
  tickets(x: number, y: number, n: number, colors: string[]): void {
    for (let i = 0; i < n; i++) {
      this.add({ kind: 'ticket', x, y, vx: (Math.random() - 0.62) * 700, vy: -260 - Math.random() * 560, max: 1 + Math.random() * 0.8, size: 6 + Math.random() * 7, color: colors[i % colors.length]!, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 16, g: 900 });
    }
  }
  puff(x: number, y: number, vx: number, vy: number, size: number, max = 0.9): void { this.add({ kind: 'puff', x, y, vx, vy, size, max, g: -40 }); }
  ring(x: number, y: number, color: string, size = 90): void { this.add({ kind: 'ring', x, y, size, color, max: 0.42 }); }
  word(text: string, x: number, y: number, color: string, size = 30): void {
    if (this.mute) return;
    // Newer words push older ones up out of the way.
    for (const w of this.words) if (w.t > 0.05 && w.y < y + 40) w.y -= size;
    this.words.push({ text, x, y, t: 0, color, size });
    if (this.words.length > 7) this.words.shift();
  }

  update(dt: number, drift: number): void {
    for (const b of this.bits) {
      b.life += dt;
      b.vy += b.g * dt;
      b.x += (b.vx - (b.kind === 'puff' || b.kind === 'ring' ? drift : drift * 0.3)) * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
    }
    this.bits = this.bits.filter((b) => b.life < b.max);
    for (const w of this.words) w.t += dt;
    this.words = this.words.filter((w) => w.t < 1.15);
    this.shake *= Math.exp(-dt * 11);
    this.flash = Math.max(0, this.flash - dt * 3.2);
  }

  draw(g: G): void {
    for (const b of this.bits) {
      const k = b.life / b.max;
      g.globalAlpha = b.kind === 'puff' ? (1 - k) * 0.75 : 1 - k * k;
      if (b.kind === 'puff') { const s = b.size * (0.6 + k * 1.5); g.drawImage(this.puffImg, b.x - s / 2, b.y - s / 2, s, s); }
      else if (b.kind === 'spark') {
        g.strokeStyle = b.color; g.lineWidth = b.size; g.lineCap = 'round';
        g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022); g.stroke();
      } else if (b.kind === 'ring') {
        g.strokeStyle = b.color; g.lineWidth = 5 * (1 - k);
        g.beginPath(); g.arc(b.x, b.y, b.size * Math.sqrt(k), 0, 7); g.stroke();
      } else {
        g.fillStyle = b.color;
        g.save(); g.translate(b.x, b.y); g.rotate(b.rot); g.scale(1, Math.cos(b.rot * 1.7));
        g.fillRect(-b.size, -b.size * 0.5, b.size * 2, b.size); g.restore();
      }
    }
    g.globalAlpha = 1;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    for (const w of this.words) {
      const pop = w.t < 0.12 ? 0.6 + (w.t / 0.12) * 0.5 : Math.max(1, 1.1 - (w.t - 0.12) * 0.8);
      g.globalAlpha = w.t > 0.8 ? 1 - (w.t - 0.8) / 0.35 : 1;
      g.font = font(w.size * pop, 800);
      const y = w.y - Math.pow(w.t, 0.6) * 46;
      g.lineWidth = 6;
      g.lineJoin = 'round';
      g.strokeStyle = 'rgba(5,6,15,.75)';
      g.strokeText(w.text, w.x, y);
      g.fillStyle = w.color;
      g.fillText(w.text, w.x, y);
    }
    g.globalAlpha = 1;
  }
}
