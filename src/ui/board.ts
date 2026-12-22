import { drawFlaps, flapTime } from '../render/flap.js';
import { C, font } from '../render/palette.js';
import type { TrainSpec } from '../../shared/schema.js';

interface Cell { text: string; from: string; at: number }

/** A split-flap board on its own canvas, so menus can lay it out with CSS. */
export class Board {
  private g: CanvasRenderingContext2D;
  private cells = new Map<string, Cell>();
  private raf = 0;
  private until = 0;
  private paint: () => void = () => {};
  onFlip: (n: number) => void = () => {};
  constructor(readonly el: HTMLCanvasElement, private calm: boolean) { this.g = el.getContext('2d')!; }

  private set(key: string, text: string, delay = 0): void {
    const now = performance.now() / 1000;
    const old = this.cells.get(key);
    if (old?.text === text) return;
    const width = Math.max(text.length, old?.text.length ?? 0);
    this.cells.set(key, { text: text.padEnd(width), from: (old?.text ?? '').padEnd(width), at: this.calm ? -99 : now + delay });
    this.until = Math.max(this.until, now + delay + flapTime(text.padEnd(width)) + 0.1);
  }
  private flaps(key: string, x: number, y: number, h: number, color: string, scale: number): void {
    const c = this.cells.get(key);
    if (c) drawFlaps(this.g, c.text, x, y, h, performance.now() / 1000 - c.at, color, c.from, scale);
  }
  private run(): void {
    cancelAnimationFrame(this.raf);
    const tick = () => { this.paint(); if (performance.now() / 1000 < this.until) this.raf = requestAnimationFrame(tick); };
    tick();
  }
  private fit(w: number, h: number): number {
    const css = this.el.getBoundingClientRect().width || w;
    const s = (css / w) * Math.min(2, window.devicePixelRatio || 1);
    this.el.width = Math.round(w * s);
    this.el.height = Math.round(h * s);
    this.el.style.aspectRatio = `${w} / ${h}`;
    this.g.setTransform(s, 0, 0, s, 0, 0);
    return Math.max(1, s);
  }

  word(text: string): void {
    this.set('w', text, 0.15);
    this.onFlip(text.length);
    this.paint = () => { const s = this.fit(text.length * 67, 100); this.flaps('w', 1, 0, 100, C.amberHot, s); };
    this.run();
  }

  /** Rows of trains. Rows that already say the right thing don't move. */
  departures(trains: TrainSpec[], rows = 6): void {
    const list = trains.slice(0, rows);
    for (let i = 0; i < rows; i++) {
      const t = list[i];
      const minute = 48 + i * 7 + (t ? (3 - t.urgency) * 3 : 0);
      this.set(`t${i}`, t ? `${minute >= 60 ? '12' : '11'}:${String(minute % 60).padStart(2, '0')}` : '     ', i * 0.07);
      this.set(`l${i}`, (t?.label ?? '').padEnd(16), i * 0.07 + 0.05);
    }
    this.onFlip(9);
    this.paint = () => {
      const narrow = this.el.clientWidth < 560;
      const h = narrow ? 44 : 40;
      const row = h + 9;
      const w = narrow ? 660 : 800;
      const s = this.fit(w, rows * row + 6);
      const g = this.g;
      g.fillStyle = '#04050C';
      g.beginPath(); g.roundRect(0, 0, w, rows * row + 6, 6); g.fill();
      for (let i = 0; i < rows; i++) {
        const y = 7 + i * row;
        this.flaps(`t${i}`, 10, y, h, '#AEB6E0', s);
        this.flaps(`l${i}`, narrow ? 172 : 160, y, h, C.amberHot, s);
        const t = list[i];
        if (!t) continue;
        const x = narrow ? 172 + 16 * h * 0.67 + 6 : 160 + 16 * h * 0.67 + 16;
        g.fillStyle = C.amber;
        for (let k = 0; k < t.stake && !narrow; k++) { g.beginPath(); g.arc(x + 6 + k * 13, y + h / 2, 4, 0, 7); g.fill(); }
        if (!narrow) {
          g.font = font(23, 700);
          g.textBaseline = 'middle';
          g.textAlign = 'right';
          g.fillStyle = t.urgency === 3 ? C.red : '#8089B5';
          g.fillText(['CAN WAIT', 'THIS WEEK', 'LAST CALL'][t.urgency - 1]!, w - 14, y + h / 2 + 1);
        }
      }
    };
    this.run();
  }

  tally(items: [string, string][]): void {
    items.forEach(([name, value], i) => this.set(name, value, 0.25 + i * 0.35));
    this.onFlip(10);
    const colors = [C.amberHot, C.amber, C.paper, C.blueHot];
    this.paint = () => {
      const h = 60;
      const s = this.fit(520, 98);
      const g = this.g;
      g.font = font(23, 600);
      const wide = items.map(([name, value]) => Math.max(g.measureText(name).width + 4, value.length * h * 0.67));
      const gap = Math.min(44, (520 - wide.reduce((a, b) => a + b, 0)) / Math.max(1, items.length - 1));
      let x = 0;
      items.forEach(([name], i) => {
        this.flaps(name, x, 0, h, colors[i]!, s);
        g.font = font(23, 600);
        g.textAlign = 'left';
        g.textBaseline = 'alphabetic';
        g.fillStyle = '#AEB6E0';
        g.fillText(name, x + 2, 88);
        x += wide[i]! + gap;
      });
    };
    this.run();
  }
  redraw(): void { this.paint(); }
}
