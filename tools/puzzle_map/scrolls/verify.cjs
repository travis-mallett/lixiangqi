// Run from the website root. All progression happens in a disposable context.
// Never fast-forward a live account to reach a later scroll.
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('@playwright/test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = pathToFileURL(path.resolve('public/puzzle-map') + '/').href;
const sizes = [
  [320, 568],
  [390, 844],
  [844, 330],
  [862, 359],
  [820, 390],
  [768, 1024],
  [990, 1102],
  [1366, 768],
  [1920, 1080],
];
const errors = [];
// Exercise the same change in media preferences that a WebView can send on
// return from system settings. An offscreen channel must not keep repainting.
async function checkMotion(page, n) {
  await page.evaluate(() => window.setCourse({ completed: 0, paused: false }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => seconds > 0.09 && inView.some(c => c.red), null, { timeout: 5000 });
  const moving = await page.evaluate(async () => {
    const cloths = cloth.filter(c => c.red);
    const rendered = cloths.length === 1 && cloths[0].el.style.visibility === 'hidden';
    const bounds =
      visible.length > 0 && visible.length < all.length && inView.length > 0 && inView.length < cloth.length;
    const boatReady =
      number !== 6 ||
      (boat.naturalWidth === 600 && document.getElementById('ferry').style.visibility === 'hidden');
    const stitching = Object.keys(silks).length === 3 && Boolean(shine);
    const timed = echoAt(0.88).zoom > 1.5 && echoAt(1.72).opacity === 0;
    window.setCourse({ paused: true });
    const stopped = seconds;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const pause = seconds === stopped && !raf;
    // Travel through the new sections and back. Suspended scenes must still
    // have a painted frame at every stop, including after buffer recycling.
    const seen = new Set();
    let buffers = true;
    for (const completed of [0, 4, 7, 10, 15, 7, 0]) {
      window.setCourse({ completed });
      locate(false);
      frameBounds(true);
      for (const layer of [...visible, ...inView]) {
        seen.add(layer);
        buffers &&= layer.canvas.width > 1 && layer.canvas.height > 1;
      }
      buffers &&= all.some(p => p.canvas.width === 1);
    }
    const covered = all.every(p => seen.has(p));
    const river =
      number !== 1 ||
      (fleet.length === 6 &&
        fleet.every(
          b =>
            b.stillHull.naturalWidth &&
            b.stillReflection.naturalWidth &&
            b.moving.width > 1 === (b.stillHull.style.visibility === 'hidden'),
        ));
    const snow = all.filter(p => p.kind === 'snow');
    const garden =
      number !== 2 || (snow[0]?.y === 0 && snow.every((p, i) => p.y + p.h === (snow[i + 1]?.y ?? height)));
    const lotus =
      number !== 3 ||
      (all.filter(p => p.kind === 'current').length === 3 &&
        all.filter(p => p.kind === 'reflection').length === 15);
    const market =
      number !== 7 ||
      (all.filter(p => p.kind === 'river').length === 3 &&
        all.some(p => p.kind === 'shadow') &&
        document.querySelectorAll('#fringe > g').length === 7 &&
        document.getElementById('fringe').style.visibility === 'hidden');
    const continuousLayers = kind => {
      const windows = all.filter(p => p.kind === kind);
      return (
        windows[0]?.y === 0 &&
        windows.every((p, i) => Math.abs(p.y + p.h - (windows[i + 1]?.y ?? height)) < 0.001)
      );
    };
    const dragon = number !== 8 || continuousLayers('thread');
    // The red signal is a reward, never another puzzle. On a paused frame
    // the canvas must render it on arrival and clear it when stepping back.
    let signalOnlyAtEnd = true;
    if (number === 9) {
      const signal = all.find(p => p.kind === 'signal');
      for (const completed of [14, 15, 14]) {
        window.setCourse({ completed });
        locate(false);
        frameBounds(true);
        const { canvas, g } = signal;
        const hasInk = () =>
          g.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 0);
        signalOnlyAtEnd &&= hasInk() === (completed === 15);
        if (completed === 15) {
          const previous = canvas.toDataURL();
          paintAt(seconds + 0.45);
          signalOnlyAtEnd &&= previous !== canvas.toDataURL();
        }
      }
      window.setCourse({ completed: 0 });
      locate(false);
      frameBounds(true);
    }
    const wall =
      number !== 9 ||
      (continuousLayers('squall') &&
        all.some(p => p.kind === 'powder') &&
        scene.pressure(1) !== scene.pressure(4) &&
        document.querySelectorAll('#course .leg > g').length > 110);
    const count = kind => all.filter(p => p.kind === kind).length;
    const stars = number !== 10 || (dipper.length === 7 && count('shell') === 3 && count('stars') > 0);
    const avenue =
      number !== 11 || (count('leaf') > 1 && count('sun') > 1 && scene.pressure(1) !== scene.pressure(4));
    const pottery =
      number !== 12 ||
      (['wheel', 'glaze', 'drips', 'kiln', 'smoke'].every(kind => count(kind) === 1) &&
        count('bamboo') === shoots.length &&
        document.getElementById('sprays').style.visibility === 'hidden');
    const palace =
      number !== 13 ||
      (count('bell') === pins.length &&
        count('incense') === 3 &&
        count('moat') === 2 &&
        document.getElementById('chimes').style.visibility === 'hidden' &&
        document.querySelector('#leg12 path').getAttribute('d').split('M').length === 3);
    const musicians =
      number !== 14 ||
      (count('tie') === 3 &&
        count('flower') > 0 &&
        document.querySelectorAll('#course [clip-path="url(#folds)"]').length === 15);
    const division =
      number !== 15 ||
      (count('current') === reaches.length &&
        count('foam') > 1 &&
        count('grass') > 1 &&
        scene.pressure(1) !== scene.pressure(4));
    return {
      palace,
      musicians,
      division,
      stars,
      avenue,
      pottery,
      rendered,
      bounds,
      boatReady,
      stitching,
      timed,
      pause,
      buffers,
      covered,
      river,
      garden,
      lotus,
      market,
      dragon,
      signalOnlyAtEnd,
      wall,
    };
  });
  for (const [property, value] of Object.entries(moving)) assert(value, 'Map ' + n + ' ' + property);
  await page.evaluate(() => window.setCourse({ paused: false, completed: 1, advance: true }));
  await page.waitForFunction(
    () =>
      raf && !document.querySelector('#feet > ellipse') && !!document.querySelector('.next[data-step="2"]'),
    null,
    { timeout: 5500 },
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(
    () => !raf && flags.style.visibility === 'hidden' && air.style.visibility === 'hidden',
  );
  assert(
    await page.evaluate(
      () =>
        cloth.every(c => c.el.style.visibility === 'visible') &&
        [...cloth, ...all].every(p => p.canvas.width === 1) &&
        (number !== 1 ||
          fleet.every(
            b =>
              b.stillHull.style.visibility === 'visible' && b.stillReflection.style.visibility === 'visible',
          )) &&
        (number !== 6 || document.getElementById('ferry').style.visibility === 'visible') &&
        (number !== 7 || document.getElementById('fringe').style.visibility === 'visible') &&
        (number !== 9 || document.getElementById('signal').style.visibility === 'visible') &&
        (number !== 12 || document.getElementById('sprays').style.visibility === 'visible') &&
        (number !== 13 || document.getElementById('chimes').style.visibility === 'visible'),
    ),
  );
}

async function check(page, n) {
  await page.goto(root + n + '.html');
  await page.waitForFunction(() => window.setCourse && ready, null, { timeout: 5000 });
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    const report = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const hits = [];
      let smallest = 1000;
      const view = paper.getBoundingClientRect();
      const scale = view.width / 724;
      if (Math.abs(view.height / view.width - 4.2) > 0.001) hits.push('height');
      if (document.documentElement.scrollWidth > window.innerWidth) hits.push('horizontal overflow');
      const plate = document.getElementById('painting');
      if (plate.naturalWidth !== 724 || plate.naturalHeight !== 3041) hits.push('plate');
      const shot = plate.getBoundingClientRect();
      if (Math.abs(view.height - shot.height) > 0.1 || Math.abs(view.top - shot.top) > 0.1)
        hits.push('alignment');
      if (paper.querySelectorAll('#course .leg').length !== 15) hits.push('route length');
      for (let completed = 0; completed <= 15; completed++) {
        window.setCourse({ completed, labels: coords.map((_, i) => 'Stop ' + (i + 1)) });
        const portrait = document.getElementById('portrait').transform.baseVal.getItem(0).matrix;
        const targets = [...paper.querySelectorAll('[data-step]')];
        const b = paper.getBoundingClientRect();
        if (targets.length !== 15 || paper.classList.contains('arrived') !== (completed === 15))
          hits.push('arrival ' + completed);
        const boxes = targets.map(station => station.querySelector('.hit').getBoundingClientRect());
        // Keep the first stroke of the brush title on the paper when a
        // short landscape WebView is centred on the final landing.
        if (completed === 15 && number >= 13) {
          const inscription = document.querySelector('#words > svg').getBoundingClientRect();
          if (inscription.top < 5 || inscription.bottom > window.innerHeight) hits.push('cropped title');
          if (boxes[14].bottom > window.innerHeight - 60) hits.push('covered final flag');
        }
        targets.forEach((station, i) => {
          const box = boxes[i];
          const [x, y] = coords[i];
          const current = i === completed;
          if (
            !station.classList.contains(current ? 'next' : i < completed ? 'cleared' : 'future') ||
            station.getAttribute('aria-label') !== 'Stop ' + (i + 1)
          )
            hits.push('state ' + i);
          if (current && (box.top < 0 || box.bottom > window.innerHeight)) hits.push('out of view ' + i);
          if (current && (box.top < 62 || box.bottom > window.innerHeight - 75))
            hits.push('under controls ' + i);
          if (current && completed > 0) {
            // The face, tassel and previous pole should clear the lower control
            // whenever both landings fit between the two rows of controls.
            const bottom = Math.max(boxes[i - 1].bottom, b.top + (portrait.f + 71) * scale);
            if (bottom - box.top <= window.innerHeight - 145 && bottom > window.innerHeight - 75)
              hits.push('covered landing ' + i);
          }
          smallest = Math.min(smallest, box.width, box.height);
          if (box.left < 0 || box.right > window.innerWidth) hits.push('edge ' + i);
          for (const other of boxes.slice(i + 1)) {
            if (
              box.left < other.right &&
              other.left < box.right &&
              box.top < other.bottom &&
              other.top < box.bottom
            )
              hits.push('overlap ' + i);
          }
          // Include the largest hem excursion and the bottom of the silk knot.
          const k = station.previousElementSibling.transform.baseVal.getItem(0).matrix.a;
          if (
            Math.abs(portrait.e - x) < 42 + k * 36 &&
            portrait.f + 41 > y - 119 * k &&
            portrait.f - 42 < y + 4
          )
            hits.push('portrait ' + completed + ' with ' + (i + 1));
          if (Math.abs(portrait.e - x) < 5 + k * 38 && portrait.f + 71 > y - 119 * k && portrait.f < y)
            hits.push('knot ' + completed + ' with ' + (i + 1));
          if (!Number.isFinite(y * scale + b.top)) hits.push('layout');
        });
      }
      return { smallest, hits: [...new Set(hits)] };
    });
    if (report.hits.length || report.smallest < 48) errors.push({ n, w, h, ...report });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    window.setCourse({ completed: 6 });
    window.MapSteps = { postMessage: k => (window.selected = k) };
  });
  const marker = page.locator('[data-step="7"]');
  await marker.press('Enter');
  assert.equal(await page.evaluate(() => window.selected), '7');
  await page.evaluate(() => (window.selected = null));
  await marker.tap({ timeout: 3000 });
  assert.equal(await page.evaluate(() => window.selected), '7');
}
(async () => {
  const engine = process.argv[2] ?? 'chromium';
  assert(['chromium', 'firefox', 'webkit'].includes(engine));
  const channel = engine === 'chromium' ? process.env.PLAYWRIGHT_CHROMIUM_CHANNEL : undefined;
  const browser = await { chromium, firefox, webkit }[engine].launch({ channel });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      hasTouch: true,
    });
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', r => errors.push(r.url()));
    const maps = [1, 2, 3, ...Object.keys(require('./plates.json')).map(Number)];
    for (const n of maps) {
      await check(page, n);
      await checkMotion(page, n);
    }
    assert.deepEqual(errors, []);
    const layouts = maps.length * sizes.length * 16;
    console.log(
      engine,
      'passed',
      layouts,
      'map layouts and',
      layouts * 15,
      'flag placements, including taps, keyboard, motion, pause and reduced motion.',
    );
  } finally {
    await browser.close();
  }
})();
