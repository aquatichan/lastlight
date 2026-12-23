// Drives the poster the way a person would. Works on the standalone page or on the app.
//   node design/frontier-dismissed/poster.check.mjs [url]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? new URL('./index.html', import.meta.url).href;
const standalone = !process.argv[2];

const browser = await chromium.launch();
async function open(options = {}, before) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  if (before) await before(page);
  await page.goto(url);
  if (options.javaScriptEnabled !== false && !before) await page.waitForSelector('.is-ready');
  return page;
}
const kept = page => page.locator('.is-kept').count();
const caption = page => page.locator('.poster-caption').first().innerText();
const main = page => page.locator('.poster-main');

const checks = {
  async 'opens as one word, nothing kept'() {
    const page = await open();
    assert.equal(await page.locator('.k').allInnerTexts().then(all => all.join('')), 'Dismissed');
    assert.equal(await page.locator('.is-open').count(), 0);
  },
  async 'she finishes: nine lines, in order, then the source'() {
    const page = await open();
    await main(page).click();
    assert.equal(await main(page).innerText(), 'Interrupt her');
    await page.waitForFunction(() => document.querySelectorAll('.is-kept').length === 9, null, { timeout: 15000 });
    await page.waitForFunction(() => /4 to 12 years/.test(document.querySelector('.poster-caption').textContent), null, { timeout: 3000 });
    assert.equal(await main(page).innerText(), 'Close the chart');
  },
  async 'interrupting folds everything back and says when'() {
    const page = await open();
    await main(page).click();
    await page.waitForFunction(() => document.querySelectorAll('.is-kept').length === 3);
    await main(page).click();
    assert.equal(await kept(page), 0);
    assert.match(await caption(page), /stopped her after 3 of 9/);
  },
  async 'a double-click does not count as interrupting'() {
    const page = await open();
    await main(page).dblclick();
    assert.equal(await main(page).innerText(), 'Interrupt her');
  },
  async 'mouse: hover peeks, leaving folds, a press keeps and explains'() {
    const page = await open();
    const line = page.locator('.line').nth(7);
    await line.hover();
    assert.equal(await page.locator('.is-open').count(), 1);
    await page.mouse.move(4, 400);
    assert.equal(await page.locator('.is-open').count(), 0);
    await line.click();
    assert.match(await caption(page), /pain not controlled by initial treatment/);
    assert.equal(await line.getAttribute('aria-pressed'), 'true');
  },
  async 'keyboard: one tab stop, arrows move and wrap, Enter keeps, Escape folds'() {
    const page = await open();
    await page.locator('.line').first().focus();
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'My periods skip months.');
    assert.equal(await page.locator('.line[tabindex="0"]').count(), 1);
    assert.equal(await page.locator('.is-open').count(), 1);
    await page.keyboard.press('Enter');
    assert.equal(await kept(page), 1);
    await page.keyboard.press('Tab'); // the source she can check comes first, then the button
    assert.match(await page.evaluate(() => document.activeElement.textContent), /NICE|PCOS/);
    await page.keyboard.press('Tab');
    assert.ok(await main(page).evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    assert.equal(await kept(page), 0);
  },
  async 'every row owns its own area: no letter catches a press meant for its neighbour'() {
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const page = await open({ viewport });
      const wrong = await page.evaluate(() => [...document.querySelectorAll('.line')].flatMap((line, i) => {
        const r = line.getBoundingClientRect();
        return [.1, .5, .9].flatMap(x => [.1, .5, .9].map(y => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)?.closest('.line') === line)).every(Boolean) ? [] : [i];
      }));
      assert.deepEqual(wrong, [], `${viewport.width}px rows ${wrong}`);
    }
  },
  async 'touch: a tap keeps the line, with no hover needed'() {
    const page = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await page.locator('.line').nth(2).tap();
    assert.equal(await kept(page), 1);
    assert.match(await caption(page), /dyschezia/);
  },
  async 'reduced motion: the whole account at once'() {
    const page = await open({ reducedMotion: 'reduce' });
    await main(page).click();
    assert.equal(await kept(page), 9);
    assert.equal(await page.locator('.g').first().evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  },
  async 'nothing is cut off or moves, from 320px to 1920px'() {
    await Promise.all([[320, 568], [360, 740], [390, 844], [768, 1024], [844, 390], [1440, 900], [1920, 1080]].map(async ([width, height]) => {
      const page = await open({ viewport: { width, height }, reducedMotion: 'reduce' });
      const top = () => page.locator('.line').first().evaluate(el => el.getBoundingClientRect().top + scrollY);
      const start = await top();
      await main(page).click();
      const at = `${width}x${height}`;
      assert.ok(Math.abs(await top() - start) < 1, `${at} moved`);
      const bounds = await page.evaluate(() => ({
        left: Math.min(...[...document.querySelectorAll('.l')].map(el => el.getBoundingClientRect().left)),
        right: Math.max(...[...document.querySelectorAll('.r')].map(el => el.getBoundingClientRect().right)),
        page: document.documentElement.scrollHeight, row: document.querySelector('.line').offsetHeight,
        size: parseFloat(getComputedStyle(document.querySelector('.line')).fontSize),
      }));
      assert.ok(bounds.left >= 0 && bounds.right <= width, `${at} text runs off: ${bounds.left} to ${bounds.right}`);
      assert.ok(bounds.row >= 44 && bounds.size >= 19, `${at} row ${bounds.row}px, text ${bounds.size}px`);
      if (height >= 740) assert.ok(bounds.page <= height, `${at} needs scrolling: ${bounds.page}`);
    }));
  },
  async 'if the font fails, every line is open and readable'() {
    const page = await open({}, page => page.route('**/*.woff2', route => route.abort()));
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.is-ready').count(), 0);
    assert.ok(await page.locator('.r').first().isVisible());
    assert.ok(!await main(page).isVisible());
  },
};
if (standalone) checks['without JavaScript, every line is open and readable'] = async () => {
  const page = await open({ javaScriptEnabled: false });
  assert.ok(await page.locator('.l').first().isVisible());
  assert.ok(!await main(page).isVisible());
};

const results = await Promise.all(Object.entries(checks).map(([name, run]) => run().then(() => [name], error => [name, error])));
await browser.close();
for (const [name, error] of results) console.log(error ? `FAIL ${name}\n     ${error.message.split('\n').slice(0, 3).join(' ')}` : `ok   ${name}`);
process.exit(results.some(([, error]) => error) ? 1 : 0);
