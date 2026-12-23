(() => {
  const poster = document.querySelector('.poster');
  const foot = poster.querySelector('.poster-foot');
  const caption = poster.querySelector('.poster-caption');
  const main = poster.querySelector('.poster-main');
  const lines = [...poster.querySelectorAll('.line')];
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const opening = caption.textContent;

  const sources = {
    nice: ['NICE NG73', 'https://www.nice.org.uk/guidance/ng73/chapter/Recommendations'],
    niceHmb: ['NICE NG88', 'https://www.nice.org.uk/guidance/ng88/chapter/Recommendations'],
    pmos: ['2023 PCOS guideline', 'https://doi.org/10.1186/s12916-025-03901-w'],
  };

  // Ink bounds in em of each letter at wdth 150, wght 800, read from the font file:
  // [left, bottom, right, top, advance]. The baseline sits at (ascent - descent) / 2 below centre.
  const ink = {
    D: [.0706, 0, 1.0192, .675, 1.0695],
    i: [.0935, 0, .3408, .7803, .4535],
    s: [.0611, -.0041, .9718, .5925, 1.036],
    m: [.0725, 0, 1.4227, .5913, 1.524],
    e: [.043, -.0068, .9915, .5926, 1.055],
    d: [.0434, -.0046, .9684, .785, 1.0685],
  };
  const baseline = (.795 - .24) / 2;

  const rows = lines.map((el, i) => {
    const [l, k, r] = el.children;
    const letter = k.textContent;
    const g = document.createElement('span');
    g.className = 'g';
    g.textContent = letter;
    k.replaceChildren(g);
    const text = l.textContent + letter + r.textContent;
    el.setAttribute('aria-label', text);
    el.setAttribute('aria-pressed', 'false');
    el.tabIndex = i ? -1 : 0;
    return { el, l, k, r, g, letter, text, kept: false };
  });

  function fit() {
    poster.classList.remove('is-ready');
    const style = getComputedStyle(poster);

    // Measure every sentence the caption can hold on a copy that screen readers never hear.
    const ruler = caption.cloneNode(false);
    ruler.removeAttribute('aria-live');
    ruler.style.cssText = `position:absolute;visibility:hidden;min-height:0;width:${foot.clientWidth}px`;
    foot.append(ruler);
    const tallest = Math.max(...[[opening], ending(), ...rows.map(reading)].map(parts => {
      ruler.replaceChildren(...parts);
      return Math.ceil(ruler.getBoundingClientRect().height);
    }));
    ruler.remove();
    poster.style.setProperty('--caption', tallest + 'px');

    const width = poster.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const above = poster.getBoundingClientRect().top + scrollY;
    const spare = innerHeight - above - foot.offsetHeight - parseFloat(getComputedStyle(foot).marginTop) - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const pitch = Math.max(44, Math.min(104, Math.floor(spare / rows.length)));

    poster.style.setProperty('--fs', '100px');
    const wide = rows.map(({ l, k, r }) => ({ l: l.offsetWidth / 100, k: k.offsetWidth / 100, r: r.offsetWidth / 100 }));
    const reach = Math.max(...wide.map(w => Math.max(w.l, w.r) + w.k / 2));
    const fs = Math.min(pitch * .72, width / 2 / reach);
    const column = Math.min(width, pitch * 5);

    poster.style.setProperty('--pitch', pitch + 'px');
    poster.style.setProperty('--fs', fs.toFixed(2) + 'px');
    poster.style.setProperty('--column', column.toFixed(1) + 'px');
    rows.forEach(({ el, letter }, i) => {
      const [left, bottom, right, top, advance] = ink[letter];
      const sx = column * (letter === 'i' ? .4 : 1) / ((right - left) * fs);
      const sy = pitch * .88 / ((top - bottom) * fs);
      el.style.setProperty('--half', (wide[i].k / 2).toFixed(4) + 'em');
      el.style.setProperty('--span', ((Math.max(wide[i].l, wide[i].r) * 2 + wide[i].k) * fs).toFixed(1) + 'px');
      el.style.setProperty('--sx', sx.toFixed(4));
      el.style.setProperty('--sy', sy.toFixed(4));
      el.style.setProperty('--tx', (-sx * ((left + right) / 2 - advance / 2) * fs).toFixed(2) + 'px');
      el.style.setProperty('--ty', (-sy * (baseline - (top + bottom) / 2) * fs).toFixed(2) + 'px');
    });
    poster.classList.add('is-ready');
  }

  let timer = 0;
  let peeked = null;
  let read = null;
  const heard = () => rows.filter(row => row.kept).length;
  const say = (...parts) => caption.replaceChildren(...parts);

  function link(label, href) {
    const a = document.createElement('a');
    a.href = href; a.textContent = label; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }

  function paint() {
    for (const row of rows) {
      row.el.classList.toggle('is-open', row.kept || row === peeked);
      row.el.classList.toggle('is-kept', row.kept);
      row.el.classList.toggle('is-read', row === read);
      row.el.setAttribute('aria-pressed', String(row.kept));
    }
    main.textContent = timer ? 'Interrupt her' : heard() === rows.length ? 'Close the chart' : 'Let her finish';
  }

  const ending = () => ['This patient is fictional. ',
    link('WHO', 'https://www.who.int/news-room/fact-sheets/detail/endometriosis'),
    ' puts the average wait for an endometriosis diagnosis at 4 to 12 years. Press a line to see how a clinician reads it.'];
  const reading = ({ el }) => [`A clinician reads this as ${el.dataset.reads}. `, link(...sources[el.dataset.source])];

  function finish() {
    clearTimeout(timer);
    timer = 0;
    say(...ending());
    paint();
  }

  function next() {
    const row = rows.find(item => !item.kept);
    if (!row) return finish();
    row.kept = true;
    timer = setTimeout(next, 420 + row.text.length * 26);
    paint();
  }

  function letHerFinish() {
    read = null;
    if (still.matches) { rows.forEach(row => { row.kept = true; }); return finish(); }
    say('She is still talking.');
    next();
  }

  function shut(interrupted) {
    const count = heard();
    clearTimeout(timer);
    timer = 0;
    read = peeked = null;
    rows.forEach(row => { row.kept = false; });
    say(interrupted ? `You stopped her after ${count} of ${rows.length}. This is what is left.` : opening);
    paint();
  }

  function keep(row) {
    if (timer) return;
    row.kept = true;
    read = row;
    say(...reading(row));
    paint();
  }

  function peek(row) {
    peeked = row;
    paint();
  }

  main.addEventListener('click', event => {
    if (timer && event.detail > 1) return; // the second half of a double-click is not an interruption
    timer ? shut(true) : heard() === rows.length ? shut(false) : letHerFinish();
  });
  poster.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (timer || heard())) shut(Boolean(timer));
  });

  rows.forEach((row, i) => {
    const { el } = row;
    // Hover is for a mouse only. A finger taps to keep, so nothing is hidden behind hover.
    el.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') peek(row); });
    el.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse' && peeked === row) peek(null); });
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) peek(row); });
    el.addEventListener('blur', () => { if (peeked === row) peek(null); });
    el.addEventListener('click', () => keep(row));
    el.addEventListener('keydown', event => {
      const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const target = rows[(to + rows.length) % rows.length].el;
      rows.forEach(item => { item.el.tabIndex = item.el === target ? 0 : -1; });
      target.focus();
    });
  });

  main.hidden = false;
  poster.classList.add('is-waiting');
  const late = new Promise(done => setTimeout(done, 3000, []));
  const start = () => { fit(); paint(); };
  // If the font fails or is slower than three seconds, the page shows its open, readable state.
  Promise.race([document.fonts.load('640 20px Anybody'), late]).catch(() => []).then(found => {
    poster.classList.remove('is-waiting');
    if (!found.length) { main.hidden = true; return; }
    start();
    let frame = 0;
    addEventListener('resize', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit); });
  });
})();
