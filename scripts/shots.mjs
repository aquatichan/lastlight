// Photographs exact moments of the game. Usage: node scripts/shots.mjs <outDir> [desktop|phone|short] [names...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');

const [out = 'shots', size = 'desktop', ...only] = process.argv.slice(2);
const base = process.env.URL ?? 'http://localhost:5173/?qa';
const sizes = { desktop: { width: 1280, height: 720 }, phone: { width: 390, height: 844 }, short: { width: 844, height: 390 } };
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: sizes[size], deviceScaleFactor: size === 'desktop' ? 1 : 2, hasTouch: size !== 'desktop', isMobile: size !== 'desktop' });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('[dispatcher]')) console.log(m.type(), m.text()); });
await page.goto(base);
await page.waitForFunction(() => window.redeye && document.fonts.check('800 40px "Big Shoulders Display Variable"'));

const want = (n) => !only.length || only.includes(n);
const snap = async (n) => { await page.screenshot({ path: `${out}/${size}-${n}.png` }); };
const freeze = () => page.evaluate(() => window.redeye.hold(true));
const go = (fn) => page.evaluate(`(() => { const r = window.redeye; r.hold(false); ${fn}; r.hold(true); })()`);
const start = async (sleeps, upper = 0.4) => { await page.reload(); await page.waitForFunction(() => window.redeye); await page.click('#play'); await go(`r.autoplay(${sleeps}, ${upper})`); };

if (want('title')) { await page.waitForTimeout(1800); await snap('title'); }
if (want('plate')) {
  await page.click('#yours');
  await page.fill('#plate-text', 'history essay due tomorrow, call mom, my UIUC application by friday, laundry');
  await page.waitForTimeout(900); await snap('plate-typing');
  await page.click('#dispatch'); await page.waitForTimeout(2600); await snap('plate-ready');
}
const moments = {
  open: [true, 'r.tick(.9)'],
  lesson: [true, 'r.tick(1.35)'],
  choose: [true, 'r.skip(w => w.launched); r.tick(.45)'],
  arrive: [true, 'r.skip(w => w.minute > 32); for (let i = 0; i < 900 && !r.world.trains.some(t => t.kind === "sleeper"); i++) r.tick(1/60); r.tick(2.6)'],
  board: [true, 'r.skip(w => w.on?.kind === "sleeper"); r.tick(.5)'],
  falling: [true, 'r.skip(w => w.time > 14 && w.on && w.on.track === 1 && w.on.kind !== "sleeper" && w.on.id > 2); r.world.input.dive = true; for (let i = 0; i < 40 && r.world.y < 490; i++) r.tick(1/60)'],
  ping: [true, 'r.skip(w => w.on && w.time > 4 && w.on.cars.some(c => c.hazards.some(h => !h.hit && c.x + h.at > 130 && c.x + h.at < 240))); r.tick(.1)'],
  ship: [true, 'r.skip(w => w.stats.shipped.length === 3); r.tick(.25)'],
  trip: [true, 'r.skip(w => w.time > 9 && w.on); const c = r.world.on.cars.find(c => c.x > 30 || c.engine); r.world.on.cars[r.world.car.index].hazards.push({ at: -r.world.car.x + 14, hit: false, icon: 1 }); r.tick(.12)'],
  choice: [true, 'r.skip(w => w.launched && w.vy > -100 && w.time > 12 && w.stats.shipped.length > 3); r.tick(.05)'],
  reel: [true, 'r.skip(w => w.time > 14 && w.on && w.on.track === 1 && w.on.kind !== "sleeper"); r.world.input.dive = true; r.world.step(1/120); r.skip(w => w.onReel); r.tick(.5)'],
  sleeper: [true, 'r.skip(w => w.on?.kind === "sleeper" && w.on.cars[1].x < -10 && !w.sleeping); r.tick(.3)'],
  sleep: [true, 'r.skip(w => w.sleepT > .02); r.tick(1.15)'],
  wake: [true, 'r.skip(w => w.sleepT > .02); r.tick(3.2)'],
  gate: [false, 'r.skip(w => w.act === 1); r.tick(1.1)'],
  bridge: [false, 'r.skip(w => w.act === 1); r.world.fatigue = .2; r.tick(5.2)'],
  tired: [false, 'r.skip(w => w.fatigue > .98 && w.on && w.minute > 200); r.tick(1.5)'],
  blink: [false, 'r.skip(w => w.fatigue > .98 && w.on && w.minute > 215); r.tick(.5); r.view.blink = 9; r.tick(.4)'],
  coast: [true, 'r.skip(w => w.act === 2 && w.minute > 262 && !w.sleeping); r.tick(5)'],
  dawn: [true, 'r.skip(w => w.minute > 350 && !w.sleeping); r.tick(2)'],
};
for (const [name, [sleeps, code]] of Object.entries(moments)) {
  if (!want(name)) continue;
  await start(sleeps); await go(code); await freeze(); await page.waitForTimeout(120); await snap(name);
}
if (want('ending')) {
  await start(true); await go('r.skip(w => w.minute > 369.5)'); await page.evaluate(() => window.redeye.hold(false));
  await page.waitForFunction(() => window.redeye.world.ended); await page.waitForTimeout(1700); await snap('dawn-sign');
  await page.waitForTimeout(7300); await snap('ending');
}
if (want('nosleep')) {
  await start(false); await go('r.skip(w => w.minute > 369.5)'); await page.evaluate(() => window.redeye.hold(false));
  await page.waitForTimeout(8500); await snap('nosleep');
}
await browser.close();
