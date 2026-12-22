/**
 * Fairness check: plays a whole night without sleeping and looks at the real pixels.
 *   1. Every ping on screen shows its pale body, whatever else is drawn there.
 *   2. However tired you are, the band around both roofs keeps its light.
 * Usage: node scripts/fair.mjs [desktop|phone|short]   (dev server running, URL= to override)
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const size = process.argv[2] ?? 'desktop';
const viewport = { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 }, short: { width: 844, height: 390 } }[size];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport, hasTouch: size !== 'desktop' });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`${process.env.URL ?? 'http://localhost:5173/'}?qa`);
await page.waitForFunction(() => window.redeye);
await page.click('#play');
const r = await page.evaluate(() => {
  const q = window.redeye;
  const g = document.getElementById('game').getContext('2d', { willReadFrequently: true });
  const out = { pings: 0, hidden: [], bands: 0, darkest: 1, darkestAt: '', worstFatigue: 0 };
  q.hold(false); q.autoplay(false); q.tick(2);
  const light = (y0, y1, rx) => { const d = g.getImageData(rx, Math.max(0, y0), 260, Math.max(1, y1 - y0)).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4); };
  for (let k = 0; k < 150 && !q.world.ended; k++) {
    const until = q.world.minute + 2.4;
    q.skip((w) => w.minute > until);
    q.tick(0.35);
    if (q.world.ended || q.world.sleeping) continue;
    const p = q.probe();
    for (const [x, y] of p.pings) {
      const s = Math.round(11 * p.scale);
      const d = g.getImageData(Math.round(x - s), Math.round(y - s), s * 2, s * 2).data;
      let pale = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 140 && d[i + 2] > 120) pale++;
      out.pings++;
      if (pale < (d.length / 4) * 0.2) out.hidden.push(`${Math.round(q.world.minute)}m x${Math.round(x)} y${Math.round(y)} ${((pale / (d.length / 4)) * 100).toFixed(0)}%`);
    }
    if (q.world.fatigue > 0.6 && !q.world.onReel) {
      // Same frame, with and without eyelids.
      const [a, b] = p.band; const rx = Math.round(p.rx);
      const tired = light(Math.round(a), Math.round(b), rx);
      const lids = q.view.lids; q.view.lids = () => {}; q.tick(1 / 1000); const awake = light(Math.round(a), Math.round(b), rx); q.view.lids = lids;
      out.bands++; out.worstFatigue = Math.max(out.worstFatigue, q.world.fatigue);
      if (tired / awake < out.darkest) { out.darkest = tired / awake; out.darkestAt = `${Math.round(q.world.minute)}m`; }
    }
  }
  return out;
});
await browser.close();
const ok = r.hidden.length === 0 && r.darkest > 0.6 && r.bands > 5 && errors.length === 0;
console.log(`${size}: ${r.pings} pings seen, ${r.hidden.length} hidden. Tired frames ${r.bands} (fatigue up to ${r.worstFatigue.toFixed(2)}), band kept at least ${(r.darkest * 100).toFixed(0)}% of its light (${r.darkestAt}). Errors ${errors.length}.`);
for (const h of r.hidden.slice(0, 12)) console.log('  hidden', h);
for (const e of errors.slice(0, 5)) console.log('  error', e);
process.exit(ok ? 0 : 1);
