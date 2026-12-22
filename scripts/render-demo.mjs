// Renders demo mode to frames and a wav, one frame at a time on a pretend clock, so nothing can stutter.
// Usage, with `npm run dev` running:
//   node scripts/render-demo.mjs frames <dir> <from> <to>   frames [from, to) as jpg
//   node scripts/render-demo.mjs shots  <dir> <t,t,...>     single frames at narration times
//   node scripts/render-demo.mjs audio  <file.wav>          the game's own sound
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [mode, out, a, b] = process.argv.slice(2);
const FPS = 60;
const LEAD = 3.4; // the title card, before the narration's zero
const SECONDS = LEAD + 81.4;

/** Runs in the page before anything else: time only moves when step() says so. */
function clock({ fps, seconds, audio }) {
  let now = 1000;
  let id = 1;
  let frames = [];
  let timers = [];
  const later = window.setTimeout.bind(window);
  performance.now = () => now;
  window.requestAnimationFrame = (f) => { frames.push([id, f]); return id++; };
  window.cancelAnimationFrame = (n) => { frames = frames.filter(([k]) => k !== n); };
  window.setTimeout = (f, ms = 0, ...args) => { timers.push([id, now + ms, () => f(...args)]); return id++; };
  window.clearTimeout = (n) => { timers = timers.filter(([k]) => k !== n); };
  // Same dice in every worker, or the smoke would jump where two pieces of the film meet.
  let seed = 7;
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const settle = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
  window.paint = true;
  for (const k of ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage']) {
    const real = CanvasRenderingContext2D.prototype[k];
    CanvasRenderingContext2D.prototype[k] = function (...args) { if (window.paint || this.canvas.id !== 'game') real.apply(this, args); };
  }
  window.step = async () => {
    now += 1000 / fps;
    for (;;) {
      const due = timers.filter(([, at]) => at <= now + 0.001).sort((x, y) => x[1] - y[1])[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      due[2]();
      await settle();
    }
    const run = frames;
    frames = [];
    for (const [, f] of run) f(now);
    await settle();
    // CSS animations follow the pretend clock too.
    for (const an of document.getAnimations()) {
      if (an.born === undefined) { an.born = now; an.pause(); }
      const end = an.effect.getComputedTiming().endTime;
      if (now - an.born >= end) an.finish(); else an.currentTime = now - an.born;
    }
  };
  if (!audio) {
    // The sound engine rolls the same dice as the picture, and the browser's audio clock runs on real time.
    // Left alone, a slow worker would chirp more birds and blink at a different moment.
    const Real = window.AudioContext;
    window.AudioContext = function () {
      const ctx = new Real();
      Object.defineProperty(ctx, 'currentTime', { get: () => now / 1000 });
      Object.defineProperty(ctx, 'state', { get: () => 'running' });
      return ctx;
    };
    return;
  }
  const RATE = 48000;
  window.AudioContext = function () {
    const off = new OfflineAudioContext(2, Math.ceil(RATE * seconds), RATE);
    Object.defineProperty(off, 'state', { get: () => 'running' });
    window.offline = off;
    return off;
  };
  // The sound engine schedules from the frame loop, so the render stops at every frame to let it.
  window.listen = async () => {
    const off = window.offline;
    let last = -1;
    for (let i = 1; i / fps < seconds; i++) {
      const at = Math.round((i / fps) * RATE / 128) * 128 / RATE;
      if (at === last) continue;
      last = at;
      void off.suspend(at).then(async () => { await window.step(); void OfflineAudioContext.prototype.resume.call(off); });
    }
    const buf = await off.startRendering();
    const [l, r] = [buf.getChannelData(0), buf.getChannelData(1)];
    const pcm = new Float32Array(l.length * 2);
    for (let i = 0; i < l.length; i++) { pcm[i * 2] = l[i]; pcm[i * 2 + 1] = r[i]; }
    const bytes = new Uint8Array(pcm.buffer);
    for (let i = 0; i < bytes.length; i += 600_000) {
      let s = '';
      for (let j = i; j < Math.min(bytes.length, i + 600_000); j += 8192) s += String.fromCharCode(...bytes.subarray(j, Math.min(bytes.length, i + 600_000, j + 8192)));
      await window.keep(btoa(s));
    }
  };
}

const browser = await chromium.launch({ args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => { console.error('page error:', e.message); process.exitCode = 1; });
await page.addInitScript(clock, { fps: FPS, seconds: SECONDS + 1, audio: mode === 'audio' });
await page.goto(`${process.env.URL ?? 'http://localhost:5173/'}?demo=1&captions=1`);
// Playwright's own waiting uses the page's clock, which is stopped. Ask from out here instead.
for (let i = 0; i < 200 && !(await page.evaluate(() => !!document.querySelector('#captions'))); i++) await new Promise((r) => setTimeout(r, 100));
await page.evaluate(async () => { await document.fonts.load('800 40px "Big Shoulders Display Variable"'); await document.fonts.ready; for (let i = 0; i < 5; i++) await window.step(); });
await page.keyboard.press('Space');
if (mode === 'audio') {
  const parts = [];
  await page.exposeFunction('keep', (s) => { parts.push(Buffer.from(s, 'base64')); });
  await page.evaluate(() => { window.paint = false; return window.listen(); });
  const data = Buffer.concat(parts);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(3, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(48000, 24); head.writeUInt32LE(48000 * 8, 28); head.writeUInt16LE(8, 32); head.writeUInt16LE(32, 34);
  head.write('data', 36); head.writeUInt32LE(data.length, 40);
  writeFileSync(out, Buffer.concat([head, data]));
} else {
  mkdirSync(out, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const go = (n, paint) => page.evaluate(async ([count, p]) => { window.paint = p; for (let i = 0; i < count; i++) await window.step(); }, [n, paint]);
  const snap = async (name) => { const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true }); writeFileSync(`${out}/${name}.jpg`, Buffer.from(data, 'base64')); };
  await go(FPS, false); // the second of black
  const list = mode === 'shots' ? a.split(',').map((t) => [Math.round((+t + LEAD) * FPS), t]) : Array.from({ length: Math.min(+b, Math.round(SECONDS * FPS)) - +a }, (_, i) => [+a + i, String(+a + i).padStart(5, '0')]);
  let at = -1;
  for (const [n, name] of list) {
    if (n - at > 1) await go(n - at - 1, false);
    await go(1, true);
    at = n;
    await snap(name);
  }
}
await browser.close();
