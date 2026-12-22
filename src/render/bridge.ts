import { C } from './palette.js';

type G = CanvasRenderingContext2D;

/**
 * A three-deck suspension bridge that carries the tracks. It moves with the rails, not with the scenery,
 * so the trains are on it. All of it is drawn behind them: nothing on this bridge may ever cover a roof.
 */
const SPAN = 2500;
const PANEL = 125;
const DECKS = [413, 543, 685] as const;
const TOP = -230;
const SAG = 246;
const STEEL = '#0D1433';
const SHADE = '#090E26';
const RIM = '#5468B4';

const wrap = (dist: number) => -(((dist % SPAN) + SPAN) % SPAN);
/** Main cable height: high at the towers, low at mid-span, always above the upper train. */
const cable = (t: number) => SAG - (SAG - TOP - 26) * (2 * t - 1) ** 2;

export function bridgeBack(g: G, dist: number, right: number, bottom: number, glow: HTMLCanvasElement): void {
  const off = wrap(dist) + 900;
  g.lineCap = 'butt';
  for (let x = off - SPAN * 1; x < right + SPAN; x += SPAN) {
    if (x > right + 200 && x - SPAN > right) break;
    // hangers down to the upper deck
    g.strokeStyle = RIM;
    g.lineWidth = 1.6;
    g.globalAlpha = 0.5;
    g.beginPath();
    for (let k = 1; k < SPAN / PANEL * 2; k++) {
      const hx = x + (k * PANEL) / 2;
      if (hx < -20 || hx > right) continue;
      g.moveTo(hx, cable((hx - x) / SPAN)); g.lineTo(hx, DECKS[0]);
    }
    g.stroke();
    g.globalAlpha = 1;
    for (const [w, color, dy] of [[12, STEEL, 0], [2.2, RIM, -5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = w;
      g.beginPath();
      for (let k = 0; k <= 48; k++) g.lineTo(x + (k / 48) * SPAN, cable(k / 48) + dy);
      g.stroke();
    }
    tower(g, x, bottom, glow);
  }
  // The frame between decks: posts and braces, with open water showing through.
  const p = -(((dist % PANEL) + PANEL) % PANEL);
  for (const [y0, y1] of [[DECKS[0] + 8, DECKS[1]], [DECKS[1] + 8, DECKS[2]]] as const) {
    g.strokeStyle = SHADE;
    g.lineWidth = 7;
    g.beginPath();
    for (let x = p - PANEL; x < right + PANEL; x += PANEL) { g.moveTo(x, y0); g.lineTo(x + PANEL / 2, y1); g.lineTo(x + PANEL, y0); }
    g.stroke();
    g.strokeStyle = RIM;
    g.globalAlpha = 0.45;
    g.lineWidth = 1.2;
    g.beginPath();
    for (let x = p - PANEL; x < right + PANEL; x += PANEL) { g.moveTo(x - 3, y0); g.lineTo(x + PANEL / 2 - 3, y1); }
    g.stroke();
    g.globalAlpha = 1;
  }
}

function tower(g: G, x: number, bottom: number, glow: HTMLCanvasElement): void {
  if (x < -200) return;
  g.fillStyle = STEEL;
  g.fillRect(x - 66, TOP, 30, bottom - TOP);
  g.fillRect(x + 36, TOP, 30, bottom - TOP);
  for (const y of [TOP + 6, -60, 96, 250]) {
    g.fillStyle = STEEL;
    g.fillRect(x - 66, y, 132, 22);
    g.fillStyle = RIM;
    g.fillRect(x - 36, y, 72, 1.8);
  }
  g.strokeStyle = STEEL;
  g.lineWidth = 9;
  g.beginPath();
  for (const [a, b] of [[-38, 96], [118, 250]] as const) { g.moveTo(x - 38, a); g.lineTo(x + 38, b); g.moveTo(x + 38, a); g.lineTo(x - 38, b); }
  g.stroke();
  g.fillStyle = RIM;
  g.fillRect(x - 66, TOP, 2.6, bottom - TOP);
  g.fillRect(x + 36, TOP, 2.6, bottom - TOP);
  g.fillStyle = C.paper;
  g.fillRect(x - 3, 244, 6, 6);
  g.globalAlpha = 0.5;
  g.drawImage(glow, x - 60, 188, 120, 120);
  g.globalAlpha = 1;
}

/** Each tower's shadow passes over the roofs. It puts the trains inside the bridge without hiding anything on them. */
export function bridgeShade(g: G, dist: number, right: number, bottom: number): void {
  for (let x = wrap(dist) + 900 - SPAN; x < right + 200; x += SPAN) {
    if (x < -200) continue;
    g.fillStyle = 'rgba(5,6,15,.26)';
    g.fillRect(x - 70, 200, 140, bottom - 200);
  }
}
