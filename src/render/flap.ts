import { C, font } from './palette.js';

/** Split-flap lettering shared by the signs in the world and the boards in the menus. */
const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:';
const cache = new Map<string, HTMLCanvasElement>();
export const clearFlapCache = () => cache.clear();

function tile(ch: string, h: number, color: string, scale: number): HTMLCanvasElement {
  const key = `${ch}|${h}|${color}|${scale}`;
  let c = cache.get(key);
  if (c) return c;
  const w = h * 0.62;
  c = document.createElement('canvas');
  c.width = Math.ceil(w * scale);
  c.height = Math.ceil(h * scale);
  const g = c.getContext('2d')!;
  g.scale(c.width / w, c.height / h);
  const body = g.createLinearGradient(0, 0, 0, h);
  body.addColorStop(0, '#1A1F3B');
  body.addColorStop(0.49, '#131730');
  body.addColorStop(0.51, '#0D1024');
  body.addColorStop(1, '#141934');
  g.fillStyle = body;
  g.beginPath();
  g.roundRect(0.5, 0, w - 1, h, h * 0.07);
  g.fill();
  g.fillStyle = color;
  g.font = font(h * 0.86, 800);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const m = g.measureText(ch).width;
  const squeeze = Math.min(1, (w * 0.86) / Math.max(1, m));
  g.save();
  g.translate(w / 2, h * 0.54);
  g.scale(squeeze, 1);
  g.fillText(ch, 0, 0);
  g.restore();
  g.fillStyle = 'rgba(3,4,12,.85)';
  g.fillRect(0, h / 2 - h * 0.012, w, Math.max(0.6, h * 0.024));
  g.fillStyle = 'rgba(255,255,255,.07)';
  g.fillRect(1, h / 2 + h * 0.014, w - 2, Math.max(0.4, h * 0.012));
  if (cache.size > 900) cache.clear();
  cache.set(key, c);
  return c;
}

export const flapWidth = (text: string, h: number) => text.length * (h * 0.62 + h * 0.05);
/** Seconds until the whole word has settled. */
export const flapTime = (text: string) => 0.32 + text.length * 0.045;

/** Draws `text`; `t` is seconds since it started flipping. `from` is what the board said before. */
export function drawFlaps(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number, t: number, color: string = C.paper, from = '', scale = 2): void {
  const w = h * 0.62;
  const step = w + h * 0.05;
  for (let i = 0; i < text.length; i++) {
    const cx = x + i * step;
    const settle = 0.2 + i * 0.045;
    const target = text[i]!;
    if (t >= settle || (from[i] === target)) { g.drawImage(tile(target, h, color, scale), cx, y, w, h); continue; }
    if (t < 0) { g.drawImage(tile(from[i] ?? ' ', h, color, scale), cx, y, w, h); continue; }
    const beat = 0.055;
    const n = Math.floor((settle - t) / beat);
    const p = 1 - ((settle - t) / beat - n);
    const at = (k: number) => (k <= 0 ? target : DRUM[(i * 7 + k * 5 + target.charCodeAt(0)) % DRUM.length]!);
    const next = tile(at(n), h, color, scale);
    const prev = tile(at(n + 1), h, color, scale);
    const sw = next.width;
    const half = next.height / 2;
    g.drawImage(next, 0, 0, sw, half, cx, y, w, h / 2);
    g.drawImage(prev, 0, half, sw, half, cx, y + h / 2, w, h / 2);
    if (p < 0.5) {
      const k = 1 - p * 2;
      g.drawImage(prev, 0, 0, sw, half, cx, y + (h / 2) * (1 - k), w, (h / 2) * k);
    } else {
      g.drawImage(next, 0, half, sw, half, cx, y + h / 2, w, (h / 2) * (p * 2 - 1));
    }
  }
}
