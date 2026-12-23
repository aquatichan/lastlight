// Records the first ten seconds of any page on a mid-range phone and a slow 4G connection.
//   node design/tools/first-ten.mjs <url> [--press "Button text"] [--out folder] [--desktop]
// Prints when the first pixels, the main content and the first control appear, how long the first
// press takes to change the screen, and how far things moved. Saves frames at 1, 3 and 10 seconds.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const [url, ...rest] = process.argv.slice(2);
if (!url) { console.error('Usage: first-ten.mjs <url> [--press "text"] [--out folder] [--desktop]'); process.exit(2); }
const option = name => rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined;
const desktop = rest.includes('--desktop');
const out = option('--out');
if (out) mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage(desktop ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Network.enable');
if (!desktop) {
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
}
await page.addInitScript(() => {
  const t = window.__ten = { lcp: 0, shift: 0, control: 0 };
  new PerformanceObserver(list => { for (const e of list.getEntries()) t.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) t.shift += e.value; }).observe({ type: 'layout-shift', buffered: true });
  const look = () => {
    const el = [...document.querySelectorAll('button, a[href], input, textarea, canvas')].find(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.height > 20 && r.top < innerHeight && e.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }); });
    if (el) t.control = performance.now(); else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

const began = Date.now();
const until = ms => new Promise(done => setTimeout(done, Math.max(0, began + ms - Date.now())));
const frame = async name => { if (out) await page.screenshot({ path: `${out}/${name}.png` }); };
const loading = page.goto(url, { waitUntil: 'load' }).catch(error => { console.error(error.message); process.exit(1); });
await until(1000); await frame('01s');
await until(3000); await frame('03s');
await loading;

let pressed;
if (option('--press')) {
  const target = page.getByRole('button', { name: option('--press') }).first();
  await target.waitFor({ timeout: 7000 });
  await target.evaluate(el => {
    window.__press = new Promise(done => el.addEventListener('pointerdown', () => {
      const from = performance.now();
      const seen = new MutationObserver(() => { seen.disconnect(); requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - from))); });
      seen.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    }, { once: true, capture: true }));
  });
  await target.click();
  pressed = await Promise.race([page.evaluate(() => window.__press), new Promise(done => setTimeout(done, 3000))]);
}
await until(10000); await frame('10s');
const seen = await page.evaluate(() => ({ ...window.__ten, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0, bytes: performance.getEntriesByType('resource').reduce((sum, e) => sum + e.transferSize, performance.getEntriesByType('navigation')[0].transferSize) }));
await browser.close();

const row = (what, value, limit, unit = 'ms') => console.log(`${value === undefined ? '-' : value <= limit ? 'ok  ' : 'OVER'} ${what.padEnd(34)} ${value === undefined ? 'no visible change in 3s' : (unit === 'ms' ? Math.round(value) : value.toFixed(3)) + unit} (limit ${limit}${unit})`);
console.log(`${url}\n${desktop ? 'desktop, no throttling' : 'phone, 1.6 Mbps, 150 ms latency, 4x slower CPU'}, ${Math.round(seen.bytes / 1024)} KB`);
row('first pixels', seen.fcp, 1000);
row('first control on screen', seen.control, 1500);
row('main content settled', seen.lcp, 2500);
row('things moved by', seen.shift, .02, '');
if (option('--press')) row('press to visible change', pressed, 100);
