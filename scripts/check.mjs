// Checks the live-Gemini path with a mocked reply, plus frame cost and audio level. Usage: node scripts/check.mjs [outDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'shots';
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const seen = [];
await page.route('**/api/dispatch', async (route) => {
  const req = route.request();
  if (req.method() === 'GET') return route.fulfill({ json: { dispatcher: 'gemini', model: 'mock' } });
  const body = req.postDataJSON();
  seen.push(body);
  await new Promise((r) => setTimeout(r, 900));
  return route.fulfill({
    headers: { 'x-dispatch-source': 'gemini', 'x-dispatch-model': 'mock-model' },
    json: {
      trains: Array.from({ length: 8 }, (_, i) => ({ label: `${body.mode.toUpperCase()} ${i}`, kind: ['quick', 'local', 'long'][i % 3], urgency: 2, stake: 3 })),
      reel_titles: ['mock reel one', 'mock reel two'], line: `Live line for ${body.mode}.`, because: `live because ${body.mode}`,
    },
  });
});
await page.addInitScript(() => {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !window.tap) { window.tap = new AnalyserNode(this.context, { fftSize: 2048 }); connect.call(this, window.tap); }
    return connect.call(this, to, ...rest);
  };
});
await page.goto(process.env.URL ?? 'http://localhost:5173/?qa');
await page.waitForFunction(() => window.redeye);
await page.click('#yours');
await page.fill('#plate-text', 'robotics final, scholarship essay');
await page.keyboard.press('Enter');
await page.waitForTimeout(150);
const instant = await page.textContent('#dispatch');
await page.waitForFunction(() => document.querySelector('#plate-line').textContent.startsWith('Live line for build.'));
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/live-plate.png` });
await page.click('#dispatch');
await page.evaluate(() => window.redeye.autoplay(true));
const level = await page.evaluate(async () => {
  const buf = new Float32Array(2048); let peak = 0; let sum = 0; let n = 0;
  for (let t = 0; t < 60; t++) { window.tap.getFloatTimeDomainData(buf); for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; } await new Promise((r) => setTimeout(r, 90)); }
  return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(3) };
});
const label = await page.evaluate(() => window.redeye.world.trains[0].spec.label);
const cost = await page.evaluate(() => +window.redeye.cost(240).toFixed(2));
await page.evaluate(() => window.redeye.skip((w) => w.act === 1));
await page.waitForTimeout(1300);
await page.evaluate(() => window.redeye.skip((w) => w.act === 2 && !w.sleeping));
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/live-final-act.png` });
const reel = await page.evaluate(() => window.redeye.world.reelTitles[0]);
await page.evaluate(() => window.redeye.skip((w) => w.ended));
await page.waitForFunction(() => document.querySelector('#note').textContent === 'Live line for note.', null, { timeout: 12000 });
await page.screenshot({ path: `${out}/live-ending.png` });
const because = await page.$$eval('#because li', (l) => l.map((x) => x.textContent));
const streak = await page.textContent('#streak');
const keys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('redeye.v1'))));
console.log(JSON.stringify({ instant, modes: seen.map((s) => s.mode), plateSent: seen.map((s) => s.plate), label, level, cost, reel, because, streak, keys, errors }, null, 1));
await browser.close();
