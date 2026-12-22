// Renders each part of the game's sound faster than real time and measures it. Usage: node scripts/levels.mjs (needs `npm run dev`)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
// Two halves side by side, so it takes half as long.
const run = async (half) => {
  const page = await browser.newPage();
  await page.goto(process.env.URL ?? 'http://localhost:5173/');
  return page.evaluate(listen, half);
};
const listen = async (half) => {
  const { Sound } = await import('/src/audio/audio.ts');
  const RATE = 48000;
  /** `set` puts the sound engine in a state; `hits` fires effects at given seconds. */
  async function render(seconds, set, hits = []) {
    const off = new OfflineAudioContext(2, RATE * seconds, RATE);
    // The engine asks for a running AudioContext. Rendering pauses every frame so it can schedule ahead as usual.
    Object.defineProperty(off, 'state', { get: () => 'running' });
    const Real = window.AudioContext;
    window.AudioContext = function () { return off; };
    const s = new Sound();
    await s.start();
    window.AudioContext = Real;
    const queue = [...hits];
    const step = 1 / 50;
    for (let i = 0; i * step < seconds; i++) {
      const t = Math.ceil((i * step * RATE) / 128) * 128 / RATE;
      void off.suspend(t).then(() => {
        const [pace, wet, asleep] = set(s, t) ?? [1, 1, false];
        while (queue.length && queue[0][0] <= t) queue.shift()[1](s);
        s.update(pace, wet, asleep);
        void OfflineAudioContext.prototype.resume.call(off);
      });
    }
    return off.startRendering();
  }
  /** Loudness roughly as an ear hears it (K-weighting), the true peak level, and where the energy sits. */
  async function measure(buf, from = 1) {
    const n = buf.length;
    const off = new OfflineAudioContext(1, n * 4, RATE * 4);
    const up = off.createBufferSource(); up.buffer = buf; up.connect(off.destination); up.start();
    let peak = 0;
    for (const v of (await off.startRendering()).getChannelData(0)) peak = Math.max(peak, Math.abs(v));
    const filtered = async (...fs) => {
      const c = new OfflineAudioContext(1, n, RATE);
      let node = c.createBufferSource(); node.buffer = buf; node.start();
      for (const [type, frequency, gain, Q] of fs) { const f = new BiquadFilterNode(c, { type, frequency, gain, Q }); node.connect(f); node = f; }
      node.connect(c.destination);
      const d = (await c.startRendering()).getChannelData(0).subarray(from * RATE);
      let sum = 0;
      for (const v of d) sum += v * v;
      return 10 * Math.log10(sum / d.length + 1e-12);
    };
    const k = [['highshelf', 1500, 4, 0.7], ['highpass', 38, 0, -6]];
    const all = await filtered();
    // Two in a row makes each edge steep enough to mean something.
    const band = async (lo, hi) => +(await filtered(['highpass', lo, 0, 0], ['highpass', lo, 0, 0], ['lowpass', hi, 0, 0], ['lowpass', hi, 0, 0]) - all).toFixed(1);
    return { peak: +(20 * Math.log10(peak)).toFixed(1), loud: +(await filtered(...k) - 0.7).toFixed(1), 'share 2-5k': await band(2000, 5000), 'share 5k+': await band(5000, 20000) };
  }
  const play = (act, more = {}) => (s) => { Object.assign(s, { running: true, act, energy: 2, ...more }); return [1, act === 2 ? 0.3 : 1, false]; };
  const out = {};
  let turn = 0;
  const add = async (name, seconds, set, hits) => { if (turn++ % 2 === half) out[name] = await measure(await render(seconds, set, hits)); };
  await add('title', 8, (s) => { s.running = false; });
  await add('city run', 8, play(0));
  await add('bridge run', 8, play(1));
  await add('coast run', 8, play(2));
  await add('coast, long streak', 8, play(2, { energy: 6 }));
  await add('tired (eyes closing)', 8, play(1, { tired: 1 }));
  await add('the feed', 8, (s, t) => { Object.assign(s, { running: true, onReel: true, reelTime: t }); });
  await add('on the Sleeper', 8, play(2, { hush: 1 }));
  await add('asleep', 4, (s) => { Object.assign(s, { running: true, act: 2, hush: 1 }); return [1, 0.3, true]; });
  await add('dawn, birds', 12, (s) => { Object.assign(s, { running: false, act: 2, birds: 1 }); return [1, 0, false]; });
  await add('dawn, no birds', 12, (s) => { Object.assign(s, { running: false, act: 2, birds: 0 }); return [1, 0, false]; });
  const pile = [[1, (s) => { s.whistle(true, 5); s.land(true); s.trip(); s.detach(true); s.arriving(true); s.heartbeat(); }], [2, (s) => { s.whistle(true, 5); s.stamp(true); s.reel(); s.board(true); }], [3, (s) => { s.dawn(true); s.whistle(true, 5); s.trip(); }]];
  await add('worst pile-up', 5, play(2, { energy: 8 }), pile);
  await add('dawn chord + stamp', 5, (s) => { Object.assign(s, { running: false, act: 2, birds: 1 }); return [1, 0, false]; }, [[1, (s) => s.dawn(true)], [2.5, (s) => s.stamp(true)]]);
  return out;
};
const [a, b] = await Promise.all([run(0), run(1)]);
console.table({ ...a, ...b });
await browser.close();
