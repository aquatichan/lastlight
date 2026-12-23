// Checks a page against design/DOCTRINE.md at four widths. Exit code 1 if anything fails.
//   node design/tools/doctrine-check.mjs <url or file> [--click "Button text"]... [--width 390]
// Needs Playwright with Chromium. It reads the rendered page, so it works on any stack.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const args = process.argv.slice(2);
const target = args[0];
if (!target) { console.error('Usage: doctrine-check.mjs <url or file> [--click "text"] [--width n]'); process.exit(2); }
const url = existsSync(target) ? pathToFileURL(target).href : target;
const all = flag => args.flatMap((value, i) => value === flag ? [args[i + 1]] : []);
const widths = all('--width').map(Number);
const sizes = [[320, 640], [390, 844], [768, 1024], [1440, 900]].filter(([w]) => !widths.length || widths.includes(w));

function audit() {
  const found = [];
  const add = (rule, el, detail = '') => found.push({ rule, where: name(el), detail });
  const name = el => el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/)[0] : '') +
    (el.textContent.trim() ? ` "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 32)}"` : '');
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && el.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true }); };
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.data).join('').trim();
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const rgb = s => { const m = s.match(/[\d.]+/g).map(Number); return { c: m.slice(0, 3), a: m[3] ?? 1 }; };
  const ground = el => { for (let e = el; e; e = e.parentElement) { const b = rgb(getComputedStyle(e).backgroundColor); if (b.a > .98) return b.c; } return [255, 255, 255]; };

  const everything = [document.documentElement, document.body, ...document.body.querySelectorAll('*')];
  for (const el of everything) {
    const s = getComputedStyle(el);
    if (el !== document.documentElement && el !== document.body && !shown(el)) continue;
    if (/gradient\(/.test(s.backgroundImage)) add('gradient', el);
    const text = own(el);
    if (!text) continue;
    if (/\s[·•|]\s/.test(' ' + text + ' ')) add('bullet separator', el);
    const r = el.getBoundingClientRect();
    const radius = parseFloat(s.borderTopLeftRadius);
    const boxed = parseFloat(s.borderTopWidth) > 0 || rgb(s.backgroundColor).a > .1;
    if (boxed && r.height < 36 && !el.closest('button, input, select, textarea, label, svg, pre, code')) add('pill or chip', el, `${Math.round(r.height)}px tall, radius ${radius}px`);
    if (!el.closest('svg, [aria-hidden=true], :disabled')) {
      const fg = rgb(s.color), a = lum(fg.c), b = lum(ground(el));
      const ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05), size = parseFloat(s.fontSize);
      const need = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700) ? 3 : 4.5;
      if (fg.a > .98 && ratio < need) add('contrast', el, `${ratio.toFixed(2)} of ${need}`);
    }
    const next = el.nextElementSibling;
    if (next && /^H[1-3]$/.test(next.tagName) && r.height < 40 && r.bottom <= next.getBoundingClientRect().top + 2 && parseFloat(s.fontSize) < parseFloat(getComputedStyle(next).fontSize) * .6) add('label above heading', el);
  }
  for (const nav of document.querySelectorAll('nav, aside')) {
    const r = nav.getBoundingClientRect();
    if (shown(nav) && r.height > innerHeight * .4 && r.width < innerWidth * .35) add('side rail', nav, `${nav.querySelectorAll('a, button').length} destinations`);
  }
  for (const f of document.querySelectorAll('footer')) if (f.querySelectorAll('a').length > 3) add('footer link farm', f);
  if (document.documentElement.scrollWidth > innerWidth) add('sideways scroll', document.body, `${document.documentElement.scrollWidth}px in ${innerWidth}px`);
  if (innerWidth < 800) for (const el of document.querySelectorAll('a, button, input, select, textarea, summary')) {
    if (!shown(el) || el.disabled || (el.tagName === 'A' && getComputedStyle(el).display === 'inline')) continue; // WCAG exempts links inside a sentence
    const box = (el.matches('input[type=checkbox], input[type=radio]') && el.closest('label') || el).getBoundingClientRect();
    if (box.height < 43.5 || box.width < 43.5) add('tap target', el, `${Math.round(box.width)}x${Math.round(box.height)}`);
  }
  return found;
}

const browser = await chromium.launch();
const results = await Promise.all(sizes.map(async ([width, height]) => {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  for (const text of all('--click')) { await page.locator('button:visible, summary:visible, a:visible').filter({ hasText: text }).first().click(); await page.waitForTimeout(250); }
  const found = [...await page.evaluate(audit), ...errors.map(detail => ({ rule: 'script error', where: 'page', detail }))];
  return { width, found };
}));
await browser.close();

let total = 0;
for (const { width, found } of results) {
  total += found.length;
  console.log(`\n${width}px: ${found.length ? found.length + ' found' : 'clean'}`);
  const groups = Map.groupBy(found, item => item.rule);
  for (const [rule, items] of groups) console.log(`  ${rule} x${items.length}\n` + items.slice(0, 4).map(i => `    ${i.where}${i.detail ? ' (' + i.detail + ')' : ''}`).join('\n') + (items.length > 4 ? `\n    and ${items.length - 4} more` : ''));
}
process.exit(total ? 1 : 0);
