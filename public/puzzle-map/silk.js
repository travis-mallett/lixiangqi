// Draw bounded foreground layers only. Keep the first scroll's pinned
// embroidery, 35-frame second impression, and 20-frame interval of rest.

const air = document.getElementById('air'),
  flags = document.getElementById('wind');
const spare =
  navigator.connection?.saveData ||
  navigator.deviceMemory <= 2 ||
  new URLSearchParams(location.search).has('light');
const { sin, cos, PI } = Math,
  TAU = 2 * PI;
const saturate = n => Math.min(1, Math.max(0, n));
const smooth = t => ((t = saturate(t)), t * t * (3 - 2 * t));
const silks = {},
  all = [];
let shine = null,
  cloth = [],
  visible = [],
  inView = [],
  scale = 1;
let ready = false,
  halt = false,
  raf = 0,
  seconds = 0,
  previousTick = 0,
  due = 0;
async function prepareCloth() {
  const sheet = new Image();
  sheet.src = silkSheet;
  await sheet.decode();
  const tile = index => {
    const el = document.createElement('canvas');
    el.width = 224;
    el.height = 336;
    el.getContext('2d').drawImage(sheet, 224 * index, 0, 224, 336, 0, 0, 224, 336);
    return el;
  };
  // The earlier scrolls have three embedded panels. A new scroll loads
  // just its own emblem alongside the two shared silk standards.
  await Promise.all(
    badge.map(async (id, i) => {
      const source = texture[i];
      if (typeof source === 'number') silks[id] = tile(source);
      else {
        const picture = new Image();
        picture.src = source;
        await picture.decode();
        silks[id] = picture;
      }
    }),
  );
  const character = tile(scene.characterTile ?? 2);
  shine = document.createElement('canvas');
  shine.width = shine.height = 448;
  const g = shine.getContext('2d');
  g.shadowColor = '#dc4200';
  g.shadowBlur = 42;
  g.drawImage(character, 0, 56, 224, 224, 14, 14, 420, 420);
  g.shadowColor = '#ff840c';
  g.shadowBlur = 20;
  g.drawImage(character, 0, 56, 224, 224, 14, 14, 420, 420);
}
function fitBanner(c) {
  if (!c.canvas) return;
  const q = Math.min(spare ? 1.35 : 2.7, Math.max(1.2, c.k * scale * devicePixelRatio));
  const width = Math.round(c.w * q),
    height = Math.round(c.h * q);
  if (c.canvas.width !== width || c.canvas.height !== height) {
    c.canvas.width = width;
    c.canvas.height = height;
    c.g.setTransform(width / c.w, 0, 0, height / c.h, 0, 0);
  }
}
function syncCloth() {
  cloth = Array.from(paper.querySelectorAll('.fabric'), (el, i) => {
    const [x, y] = coords[i];
    const type = el.querySelector('use').getAttribute('href').slice(1, -5);
    const k = el.parentNode.parentNode.transform.baseVal.getItem(0).matrix.a;
    const red = type === 'red',
      w = red ? 202 : 112,
      h = red ? 202 : 93,
      top = red ? -73 : -5;
    const canvas = layerCanvas(x - (k * w) / 2, y + (top - 93) * k, k * w, k * h);
    const c = {
      el,
      x,
      y,
      k,
      w,
      h,
      top,
      type,
      red,
      canvas,
      g: canvas.getContext('2d'),
      phase: y * 0.0056 - x * 0.0031,
    };
    canvas.dataset.silk = type;
    return c;
  });
  flags.replaceChildren(...cloth.map(c => c.canvas));
  if (ready) fit();
}
// The base glyph remains stitched into the moving fabric. A second copy
// expands with deceleration, disappears at its widest and rests for 20 frames.
function echoAt(t) {
  const cycle = 55 / 30,
    active = 35 / 30;
  const ph = (t + cycle - 0.26) % cycle;
  if (ph >= active) return { opacity: 0, zoom: 1 };
  const f = ph / active;
  return {
    zoom: 1 + 0.3 * 3.23 * (1 - (1 - f) ** 1.93),
    opacity: 0.93 * smooth(f / 0.32) * (1 - smooth((f - 0.43) / 0.57)),
  };
}
function banner(c, t) {
  const clothMotion = scene.breeze * (c.red ? 1 : 0.5);
  const texture = silks[c.type];
  if (!texture) {
    c.el.style.visibility = 'visible';
    return;
  }
  const g = c.g;
  g.clearRect(0, 0, c.w, c.h);
  g.save();
  g.translate(c.w / 2, -c.top);
  const wind = t * 2.51 + c.phase + 0.31 * sin(t * 0.73 + c.phase);
  const gust = 1 + 0.22 * sin(t * 1.23 + c.phase);
  const bias = scene.pressure
    ? -23 * scene.pressure(t) + 6.7 * sin(wind * 1.45) + 3.5 * sin(wind * 2.41)
    : -6.5 + gust * (12.7 * sin(wind) + 3.6 * sin(wind * 1.67 - 0.83));
  const wave = 4.1 * t + c.phase;
  // A travelling fold, with its root fixed to the rod and slack at the hem.
  const bend = u =>
    clothMotion *
    (u * bias +
      4.4 * u * sin(wind - 2.6 * u) +
      5.8 * sin(u * PI * 0.91) * sin(wave - 3.18 * u) +
      2.45 * u * u * sin(6.9 * t - u * 5.4));
  const fall = u => 76 * u - clothMotion * u * u * (1.85 + bias * bias * 0.005 + 1.35 * sin(wave - 0.63));
  const count = spare ? 12 : 22;
  let x0 = 0,
    y0 = -4;
  for (let j = 1; j <= count; j++) {
    const v = (84 * j) / count - 4,
      u = saturate(v / 76);
    const x1 = bend(u),
      y1 = fall(u) + Math.max(0, v - 76);
    const h = y1 - y0;
    const width = 1 - clothMotion * 0.045 * sin(u * PI * 0.93) * (0.94 + sin(wave - 3 * u));
    // Each strip shears from the previous edge. No rigid pivot at the pole.
    g.save();
    g.transform(width, 0, (x1 - x0) / h, 1, x0, y0);
    g.drawImage(texture, 0, ((j - 1) * 336) / count, 224, 336 / count, -28, 0, 56, h + 0.27);
    g.restore();
    x0 = x1;
    y0 = y1;
  }
  const ridge = sin(wave * 0.78) * 22 * clothMotion;
  const sheen = g.createLinearGradient(ridge - 27, 0, ridge + 23, 6);
  sheen.addColorStop(0, 'rgba(79,24,4,0)');
  sheen.addColorStop(0.22, 'rgba(64,24,10,.20)');
  sheen.addColorStop(0.52, 'rgba(255,229,163,.24)');
  sheen.addColorStop(0.9, 'rgba(52,22,7,.11)');
  sheen.addColorStop(1, 'rgba(58,12,5,0)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = sheen;
  g.fillRect(-57, 0, 114, 84);
  g.globalCompositeOperation = 'source-over';
  if (c.red && shine) {
    const e = echoAt(t);
    if (e.opacity > 0.003) {
      const w = e.zoom * 26 * (448 / 308);
      g.globalAlpha = e.opacity;
      g.drawImage(shine, bend(28 / 76) - w * 0.5, fall(28 / 76) - w * 0.5, w, w);
    }
  }
  g.restore();
  c.el.style.visibility = 'hidden';
}

function layerCanvas(x, y, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  Object.assign(canvas.style, {
    left: (x / width) * 100 + '%',
    top: (y / height) * 100 + '%',
    width: (w / width) * 100 + '%',
    height: (h / height) * 100 + '%',
  });
  return canvas;
}
// Local subjects (e.g. a lantern pivot) can draw in their own small rectangle.
// Landscape brushes that follow the route use coordinates in the whole painting.
function region(x, y, w, h, draw) {
  return localRegion(x, y, w, h, (g, t) => {
    g.translate(-x, -y);
    draw(g, t);
  });
}
function localRegion(x, y, w, h, draw) {
  const canvas = layerCanvas(x, y, w, h);
  air.append(canvas);
  const part = { canvas, g: canvas.getContext('2d'), x, y, w, h, draw };
  all.push(part);
  return part;
}
function fitRegion(p) {
  const density = Math.max(1, scale * devicePixelRatio);
  const ratio = Math.min(spare ? 1 : density, p.density ?? 1.5);
  const w = Math.round(p.w * ratio),
    h = Math.round(p.h * ratio);
  if (p.canvas.width !== w || p.canvas.height !== h) {
    p.canvas.width = w;
    p.canvas.height = h;
    p.g.setTransform(w / p.w, 0, 0, h / p.h, 0, 0);
  }
}
// Long scrolls should cost roughly one viewport of animation buffers. Keep a
// small margin on reversal so hovering near a boundary never thrashes a layer.
function release(p) {
  if (p.canvas.width === 1) return;
  p.canvas.width = p.canvas.height = 1;
  if (p.el) p.el.style.visibility = 'visible';
  p.onRelease?.();
}
function fit() {
  const rect = paper.getBoundingClientRect();
  if (!rect.width) return;
  scale = rect.width / width;
  frameBounds(true);
}
function frameBounds(force = false) {
  if (!ready || document.hidden || limited.matches) return;
  const top = (-paper.getBoundingClientRect().top - 48) / scale,
    bottom = top + (innerHeight + 96) / scale;
  visible = all.filter(p => p.y + p.h > top && p.y < bottom);
  inView = cloth.filter(c => c.y > top && c.y - 206 < bottom);
  for (const p of all) if (p.y + p.h < top - 128 || p.y > bottom + 128) release(p);
  for (const c of cloth) if (c.y < top - 128 || c.y - 206 > bottom + 128) release(c);
  if (
    force === true ||
    !raf ||
    visible.some(p => p.canvas.width === 1) ||
    inView.some(c => c.canvas.width === 1)
  )
    paintAt(seconds);
}
function paintAt(t, whole = false) {
  for (const p of whole ? all : visible) {
    fitRegion(p);
    p.g.clearRect(0, 0, p.w, p.h);
    p.g.save();
    p.draw(p.g, t);
    p.g.restore();
  }
  for (const c of whole ? cloth : inView) {
    fitBanner(c);
    banner(c, t);
  }
}
const interval = 1000 / (spare ? 16 : 30);
function tick(stamp) {
  if (!previousTick) previousTick = due = stamp;
  if (stamp >= due - 0.25) {
    due = stamp + interval - Math.min(interval * 0.8, Math.max(0, stamp - due));
    seconds += Math.min(120, stamp - previousTick) / 1000;
    previousTick = stamp;
    paintAt(seconds);
  }
  raf = requestAnimationFrame(tick);
}
let stillPose;
function resume() {
  cancelAnimationFrame(raf);
  raf = 0;
  previousTick = 0;
  const still = limited.matches;
  air.style.visibility = flags.style.visibility = still ? 'hidden' : 'visible';
  if (still) {
    for (const p of all) release(p);
    for (const c of cloth) {
      release(c);
      c.el.style.visibility = 'visible';
    }
  }
  stillPose?.(still);
  if (number === 6)
    document.getElementById('ferry').style.visibility = still || !boat.naturalWidth ? 'visible' : 'hidden';
  if (!ready || document.hidden || still) return;
  fit();
  if (!halt) raf = requestAnimationFrame(tick);
}
async function startScene() {
  const assets = [
    prepareCloth(),
    ...Array.from(document.querySelectorAll('main img'), image => image.decode()),
  ];
  if (number === 6) {
    boat.src = '6-ferry.webp';
    assets.push(boat.decode());
  }
  await Promise.allSettled(assets);
  stillPose = await installLandscape();
  ready = true;
  resume();
  document.addEventListener('visibilitychange', resume);
  limited.addEventListener('change', resume);
  addEventListener('scroll', frameBounds, { passive: true });
  addEventListener('resize', fit);
}
