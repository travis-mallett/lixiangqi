// All coordinates are in the scroll, even inside a small locally redrawn
// area. Distant motion and the wind in the standards share elapsed seconds.
const boat = new Image();
const part = x => x - Math.floor(x);
const noise = i => part(Math.sin(i * 12.9898 + 107.23) * 43758.5453);
const envelope = u => smooth(u * 5) * smooth((1 - u) * 4);
function line(g, c, w, x, y, dx, dy) {
  g.strokeStyle = c;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + dx, y + dy);
  g.stroke();
}
function pool(g, x, y, rx, ry, ink, alpha) {
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.scale(rx, ry);
  const wash = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  wash.addColorStop(0, ink);
  wash.addColorStop(1, ink + '00');
  g.fillStyle = wash;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}
// A few hand-shaped, slanting banks of ink wash. Every new bank begins
// beyond the first peak, thins in the middle, then vanishes into open air.
function cloud(x, y, w, h, strength, drift = -1) {
  region(x, y, w, h, (g, t) => {
    g.translate(x, y);
    for (let k = 0; k < 6; k++) {
      const a = noise(10 + k + y);
      const u = part(t * (0.041 + 0.024 * a) + k * 0.389);
      const l = (drift < 0 ? 1 - u : u) * 0.7 + 0.15;
      const px = l * w,
        py = h * (0.28 + 0.42 * a + 0.082 * sin(5 * u + 2 * k));
      g.save();
      g.translate(px, py);
      g.rotate(-0.12 + 0.19 * noise(k));
      const alpha = envelope(u) * strength;
      pool(g, 0, 0, w * (0.18 + 0.074 * a), h * (0.124 + 0.051 * a), '#fffbf1', alpha);
      pool(g, w * 0.084, h * 0.075, w * 0.227, h * 0.078, '#fbf7ef', alpha * 0.66);
      pool(g, w * 0.01, -h * 0.051, w * 0.118, h * 0.16, '#fffaf1', alpha * 0.62);
      g.restore();
    }
  });
}
// The hot column first rises almost vertically. Wind pulls the cooler
// ends to the left. Rounded edges disperse before reaching the boundary.
function plume(x, y, wind, rise, dark = false) {
  const r = rise * 0.27;
  region(x - wind - r, y - rise - r, wind + 2 * r, rise + 1.5 * r, (g, t) => {
    for (let j = 0; j < 14; j++) {
      const u = part(j / 14 + t * (dark ? 0.105 : 0.142));
      const wide = (0.03 + 0.185 * u) * rise;
      const dx =
        wind * Math.pow(u, 1.55) +
        0.14 * rise * u * sin(u * 9 - t * 1.27 + y) +
        0.03 * rise * u * sin(22 * u - t * 0.72);
      pool(
        g,
        x - dx,
        y - rise * u,
        wide,
        wide * 1.24,
        dark ? '#655245' : '#fffef6',
        envelope(u) * (dark ? 0.183 : 0.32),
      );
    }
  });
}
function wick(x, y, r, phase) {
  region(x - r, y - r, r * 2, r * 2, (g, t) => {
    const f = 0.78 + 0.13 * sin(2.7 * t + phase) + 0.078 * sin(6.6 * t + phase) + 0.046 * cos(t * 10 + phase);
    pool(g, x, y, r, r, '#ff9e28', 0.57 * f);
    pool(g, x, y, r * 0.42, r * 0.49, '#ffdd64', f);
    pool(g, x, y, r * 0.16, r * 0.25, '#fffeca', f);
  });
}
// Bands are clipped to the channel. White marks speed up on the descent,
// spread briefly on a ledge and begin afresh from the next lip.
function stream(g, t, points, w, speed, ink) {
  g.lineCap = 'round';
  const count = spare ? 9 : 17;
  const lanes = [];
  let total = 0;
  for (let k = 1; k < points.length; k++) {
    const [x, y] = points[k - 1],
      [a, b] = points[k];
    const dx = a - x,
      dy = b - y,
      len = Math.hypot(dx, dy);
    lanes.push({ x, y, dx, dy, len, from: total, nx: -dy / len, ny: dx / len });
    total += len;
  }
  for (let i = 0; i < count; i++) {
    const seed = noise(i + 21.5);
    const u = part(i / count + (speed * t * (0.66 + seed * 0.44)) / total);
    const at = total * (0.47 * u + 0.53 * u * u);
    const lane = lanes.find(s => s.from + s.len >= at);
    const { x, y, dx, dy, len, from, nx, ny } = lane;
    const cross = (noise(i + 39) - 0.5) * w + 0.7 * sin(18 * u + seed * 24);
    const l = (at - from) / len;
    const px = x + dx * l + nx * cross,
      py = y + dy * l + ny * cross;
    const length = (0.26 + seed) * Math.min(18, len * 0.6) * (0.6 + 0.74 * u);
    g.globalAlpha = envelope(u) * (0.51 + seed * 0.36);
    line(g, i % 4 ? '#fffdf3' : ink, 1 + seed * 1.65, px, py, (-dx / len) * length, (-dy / len) * length);
  }
  const [a, b] = points.at(-1);
  for (let j = 0; j < 8; j++) {
    const v = part(0.95 * t + j * 0.638);
    const dx = (noise(j + 14) - 0.5) * (w + 17 * v);
    g.globalAlpha = 0.67 * envelope(v);
    g.fillStyle = '#fffdf5';
    g.beginPath();
    g.arc(a + dx, b - v * (1 - v) * 23, 1.5 - 0.8 * v, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}
// A thin wavering stroke, then an opening oval, gives the water a moving
// surface without scrolling a rectangular patch of the landscape.
function ripple(g, t, x, y, rx, ry, alpha = 1, rate = 0.38) {
  for (let i = 0; i < 3; i++) {
    const u = part(t * rate + i / 3 + y * 0.01);
    g.save();
    g.translate(x + u * 3, y);
    g.globalAlpha *= alpha * envelope(u) * (1 - u * 0.65);
    g.lineWidth = 1.12;
    for (let j = 0; j < 2; j++) {
      g.strokeStyle = j ? '#fffcec' : '#806446';
      g.beginPath();
      g.ellipse(0, j, rx * (0.24 + 0.76 * u), ry * (0.29 + 0.71 * u), 0.009, 0.08 + 0.6 * i, 2.42 + 0.45 * i);
      g.stroke();
      g.beginPath();
      g.ellipse(0, j, rx * (0.24 + 0.76 * u), ry * (0.29 + 0.71 * u), 0.009, 3.14 + u * 0.4, 5.18 + u * 0.64);
      g.stroke();
    }
    g.restore();
  }
}
function wavelets(g, t, x, y, w, h, intensity = 1) {
  const count = Math.round(w * (spare ? 0.057 : 0.105));
  g.save();
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const a = noise(i + 53),
      b = noise(i + 204);
    const u = part(t * (0.19 + a * 0.18) + 22 * noise(i + 37));
    const px = x + (0.095 + 0.78 * b) * w + sin(u * 5) * Math.min(8, 0.05 * w);
    const py = y + h * a + 3.2 * (u - 0.5);
    const l = Math.min(26, w * 0.16) * (0.36 + 0.77 * noise(i + 50)) * (0.66 + 0.34 * sin(u * PI));
    g.globalAlpha = intensity * envelope(u) * (0.36 + 0.41 * noise(i + 9));
    line(g, i % 4 ? '#fffcec' : '#967849', 0.64 + 1.08 * a, px - l / 2, py, l, 0.63 * sin(u * 5 + i));
  }
  g.restore();
}
// A swift crosses a wide quiet interval, gliding between short bursts of
// beats. Each wing is two hinged curves. The forked tail follows the body.
function swifts(x, y, w, h, count, period, size) {
  region(x, y, w, h, (g, t) => {
    const clock = t / period;
    for (let i = 0; i < count; i++) {
      const u = part(clock - 0.032 * i);
      const drift = noise(i + 55) - 0.5;
      const f = 1.41 * t + i * 1.5;
      const flap = 0.85 * sin(21.8 * t + i) * smooth((sin(f) + 0.19) * 2.4);
      const sail = 0.38 + 0.21 * sin(t * 1.3 + i);
      const dx = x + w * (0.05 + 0.9 * u);
      const dy = y + h * (0.5 + 0.29 * sin(5 * u + 1.28) + 0.22 * drift) + 4 * sin(17 * u + i);
      const s = size * (0.86 + 0.29 * drift);
      g.save();
      g.globalAlpha = 0.86 * envelope(u);
      g.translate(dx, dy);
      g.rotate(-0.14 + 0.29 * cos(5 * u + 1.25));
      g.scale(s, s);
      g.fillStyle = '#342d29';
      g.beginPath();
      g.moveTo(-8, -1);
      g.quadraticCurveTo(-2, -0.6, 4, -1.45);
      g.lineTo(7, -0.5);
      g.lineTo(4, 0.3);
      g.quadraticCurveTo(3, 1.7, -4, 0.9);
      g.lineTo(-10, 3);
      g.lineTo(-6, 0);
      g.fill();
      for (const sign of [-1, 1]) {
        const v = sign * (sail + 0.15) + flap;
        g.beginPath();
        g.moveTo(3, 0);
        g.quadraticCurveTo(3, -v * 9, -12, -v * 14);
        g.quadraticCurveTo(-5, -v * 8, -2, 0);
        g.fill();
      }
      g.restore();
    }
  });
}
// The roots remain still and the tips move in phase with the silk.
// These narrow wet lines are new pendant shoots over the painted tree.
function willow(x, y, length, dir) {
  const w = length * 0.52;
  region(x - w, y - 4, 2 * w, length + 10, (g, t) => {
    g.lineCap = 'round';
    for (let j = 0; j < 7; j++) {
      const len = length * (0.59 + 0.38 * noise(j + y)),
        offset = (j - 3) * 0.043 * length;
      const theta = t * 1.75 + y * 0.034 + j * 0.32;
      let a = x + offset,
        b = y;
      g.globalAlpha = 0.8;
      for (let i = 1; i <= 10; i++) {
        const u = i / 10;
        const bend =
          dir * (0.105 * sin(u * 2.6) + u * 0.038) +
          u * u * (0.057 * sin(theta - u * 3) + 0.025 * sin(theta * 1.52 - u * 5));
        const p = x + offset + len * bend,
          q = y + len * u;
        line(g, j % 3 ? '#787132' : '#525a27', 1 - u * 0.5, a, b, p - a, q - b);
        if (i > 2) {
          const right = i % 2 ? 1 : -1;
          g.fillStyle = j % 3 ? '#a5a335' : '#727c2f';
          g.beginPath();
          g.moveTo(a, b);
          g.quadraticCurveTo(a + right * 5, b + 2, a + right * 4 + (p - a), b + len * 0.098);
          g.quadraticCurveTo(a + right * 2, b + 3, a, b);
          g.fill();
        }
        a = p;
        b = q;
      }
    }
  });
}
function petals(x, y, w, h, count, gold = false) {
  const colors = gold
    ? ['#9d521c', '#c57a20', '#f5b12a', '#bd5722']
    : ['#dd7971', '#f3a696', '#f5bdc1', '#cb6069'];
  region(x, y, w, h, (g, t) => {
    for (let k = 0; k < count; k++) {
      const r = noise(k + y),
        a = noise(111 + k);
      const u = part(t * (0.077 + 0.071 * r) + noise(k + 90 + y));
      const theta = t * (2.2 + r) + a * 23;
      const dy = u + 0.016 * sin(theta * 0.8) * r;
      const dx = 0.49 + a * 0.46 - 0.43 * u + 0.041 * sin(theta * 0.65 + u * 2);
      g.save();
      g.translate(x + dx * w, y + dy * h);
      g.rotate(sin(theta) + 5 * u + a * 8);
      const s = 0.58 + r * 0.67;
      g.scale(s * (0.64 + 0.36 * cos(theta)), s);
      g.globalAlpha = 0.96 * envelope(u);
      g.beginPath();
      g.moveTo(0.6, 3.9);
      g.quadraticCurveTo(-6, -2, -1, -4.5);
      g.lineTo(-0.4, -3.3);
      g.quadraticCurveTo(5, -5, 0.6, 3.9);
      g.fillStyle = colors[k % 4];
      g.fill();
      g.strokeStyle = gold ? '#8f4d22' : '#aa514b';
      g.lineWidth = 0.49;
      g.stroke();
      line(g, '#fff2c7', 0.9, 0, 2, -0.5, -3);
      g.restore();
    }
  });
}
