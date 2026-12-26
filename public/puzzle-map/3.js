// 隔水相望 · Each stop is [pole x, pole y, portrait offset, optional lift].
// The path gives the two cubic controls between each pair of feet, then the arrival.
const scene = {
  number: 3,
  name: '隔水相望',
  breeze: 0.303,
  arrival: [260, 347],
  stops: [
    [99, 2984, 110, 51],
    [227, 2799, 99],
    [152, 2624, -93],
    [326, 2425, -93],
    [456, 2208, 97],
    [194, 2024, -97],
    [391, 1848, -105],
    [293, 1651, -92, 53],
    [508, 1456, 102],
    [379, 1213, -106],
    [279, 1007, 93, 103],
    [396, 696, 98],
    [206, 621, -94],
    [330, 508, 90, 62],
    [187, 409, -94],
  ],
  path: [
    [96, 2894, 207, 2880],
    [228, 2721, 145, 2712],
    [186, 2546, 301, 2523],
    [312, 2332, 500, 2349],
    [338, 2176, 177, 2156],
    [199, 1908, 381, 1971],
    [430, 1751, 281, 1735],
    [313, 1559, 490, 1595],
    [510, 1357, 254, 1377],
    [515, 1085, 322, 1076],
    [272, 875, 433, 816],
    [351, 658, 244, 677],
    [185, 566, 330, 580],
    [318, 444, 196, 477],
    [172, 368, 193, 351],
  ],
  characterTile: 3,
  futureScale: 0.82,
};

function trail(i, [x, y], bend) {
  const [a, b, c, d, e, f] = bend;
  const n = v => v.toFixed(1);
  const point = (k, l, m, h, t) =>
    k * (1 - t) ** 3 + 3 * l * t * (1 - t) ** 2 + 3 * m * t * t * (1 - t) + h * t ** 3;
  const path = `M${x} ${y}C${bend.join(' ')}`;
  const count = Math.round((Math.hypot(x - e, y - f) + 30) / 17);
  let key = 2467 + i * 13;
  const rnd = () => (key = (key * 16807) % 2147483647) / 2147483647;
  const marks = [];
  for (let j = 1; j < count; j++) {
    const t = (j + 0.3 * (rnd() - 0.5)) / count;
    const px = point(x, a, c, e, t),
      py = point(y, b, d, f, t);
    const size = (rnd() * 0.46 + 0.61) * (j % 4 === 1 ? 1.25 : 1);
    const rot = (rnd() - 0.5) * 21;
    marks.push(`<g transform="translate(${n(px)} ${n(py)}) rotate(${n(rot)}) scale(${n(size)} .86)">
   <path d="M-9 1.5Q-2 4 9 1.4M-14 1L-9 3M6 4L11 2" stroke="#f3d995" stroke-width="1" stroke-linecap="round"/>
   <path d="M-7 0Q-6 -3.8 1 -3.3Q5 -3.5 7 -1.5L2 .2L7 .5Q3 4 -4 2Q-8 1 -7 0" fill="${greens[(i + j) % 6]}" stroke="#7d7631" stroke-width=".6"/>
   <path d="M-6 .7Q-4 3 5 1.6M-6 -1L-3 -2" stroke="#d0b56b" stroke-width=".7"/>
   <ellipse rx="1.2" ry=".76" fill="#ead48c"/>
   <ellipse cx="${j % 2 ? 11 : -11}" cy="${n(6 * rnd() - 3)}" rx="${n(1.7 + 1.4 * rnd())}" ry="1.3" fill="#758344"/>
   </g>`);
  }
  const screen =
    i === 10 ? ' mask="url(#crossing)"' : i === 1 || i === 2 || i === 3 ? ' mask="url(#behindReed)"' : '';
  return `<g class="leg" id="leg${i + 1}"${screen}>
   <path d="${path}" stroke-width="2" stroke="#988049" opacity=".62"/>
   <path d="${path}" stroke-width="1.65" stroke="#ffdc85" transform="translate(0 -.9)" stroke-dasharray="12 3 4 1 27 6 5 1"/>
   <path d="${path}" stroke-width=".75" stroke="#fff3b5" stroke-dasharray="11 8 32 12 4 8" transform="translate(3 2.8)"/>
   ${marks.join('')}</g>`;
}

async function installLandscape() {
  // Coordinates are shared with the painted silk. No layout reads inside a frame.
  const painting = document.getElementById('painting');
  const budLayer = document.getElementById('bloom');
  const heads = new Image();
  heads.src = document.getElementById('plant').getAttribute('href');
  await Promise.allSettled([heads.decode()]);
  const randStream = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  function oval(g, x, y, w, h, color, rot = 0) {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(x, y, w, h, rot, 0, TAU);
    g.fill();
  }
  function fine(g, path, color, width) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke(path);
  }
  // A reduced-motion preview uses the same two paintings in the SVG master.
  // In motion a curved stem bears the flower head. Its base never translates.
  const arrival = localRegion(185, 176, 169, 195, (g, t) => {
    if (!heads.naturalWidth) return;
    const opened = progress === 15;
    const wind = t * 1.61 + 1.1;
    const lean = (3.85 * sin(wind) + 1.14 * sin(t * 2.57) + 0.78 * cos(t * 0.69)) * (opened ? 0.79 : 1);
    const x = 268 + lean,
      y = 287 + 0.14 * lean;
    g.translate(-185, -176);
    const stem = new Path2D();
    stem.moveTo(260, 347);
    stem.quadraticCurveTo(253 + lean * 0.17, 318, x, y);
    fine(g, stem, '#444e24', 3.4);
    fine(g, stem, '#717833', 2.3);
    g.save();
    g.translate(1, 0);
    fine(g, stem, '#c9b961', 0.72);
    g.restore();
    oval(g, 260, 348, 7, 1.1, '#736836');
    for (let i = 0; i < 3; i++) {
      const w = 15 + 7 * i + 3 * cos(t * 1.7 + i);
      g.beginPath();
      g.ellipse(260, 348, w, 2.8 + i * 1.6, 0, 0.22 + i * 0.37, 2.9 + i * 0.94);
      g.strokeStyle = '#fae3a6';
      g.lineWidth = 0.9;
      g.stroke();
    }
    g.translate(x, y);
    g.rotate((opened ? 0 : 0.135) + lean * 0.014 + 0.023 * sin(wind - 0.57));
    const s = heads.naturalWidth / 1774;
    if (opened)
      g.drawImage(
        heads,
        600 * s,
        0,
        1174 * s,
        887 * s,
        (600 - 1171) * 0.106,
        -714 * 0.106,
        1174 * 0.106,
        887 * 0.106,
      );
    else g.drawImage(heads, 0, 0, 585 * s, 887 * s, -338 * 0.067, -768 * 0.067, 585 * 0.067, 887 * 0.067);
  });
  arrival.kind = 'lotus';

  // Sit each standard in the water. Variable interrupted strokes form a
  // reflection that belongs to its anchor and its current state.
  for (const [i, [x, y]] of coords.entries()) {
    const contact = localRegion(x - 59, y - 6, 118, 52, (g, t) => {
      g.translate(59, 6);
      const wave = t * 2.84 + x * 0.022;
      const ink = i === progress ? '#a83318' : i < progress ? '#204e42' : '#fff2c1';
      for (let j = 0; j < (spare ? 5 : 10); j++) {
        const d = (j + 0.4) / (spare ? 5 : 10);
        const w = 6 + 12 * d;
        const v = 11 + 29 * d + 1.23 * cos(wave - j * 0.38);
        const u = (1 + 4 * d) * sin(wave - 12 * d) + 2 * sin(j * 1.93 + 0.61 * t);
        const amp = 0.25 * (1 - d);
        g.globalAlpha = amp;
        g.fillStyle = ink;
        g.beginPath();
        g.moveTo(u - w, v);
        g.quadraticCurveTo(u, v - 1.8, u + w * 0.89, v + 0.27);
        g.lineTo(u + w * 0.34, v + 1.37);
        g.lineTo(u - 0.54 * w, v + 1.25);
        g.fill();
      }
      for (let j = 0; j < 2; j++) {
        const p = fraction(0.29 * t + i * 0.37 + j * 0.5);
        const r = 26 + 29 * p;
        g.globalAlpha = 0.72 * sin(p * PI);
        g.beginPath();
        g.ellipse(0, 0.8, r, r * 0.232, 0.015, 0.14 + j * 0.44, 2.35 + j * 0.52);
        g.strokeStyle = '#fff2b9';
        g.lineWidth = 1.1;
        g.stroke();
      }
    });
    contact.kind = 'reflection';
    contact.canvas.className = 'marker-reflection';
  }
  // Re-sample just the reflected ink below the two waterlines. The bird
  // itself stays entirely outside the water. Wakes travel across the reflection.
  function craneWater(x, y, w, h) {
    const echo = localRegion(x, y, w, h, (g, t) => {
      const stride = spare ? 2.5 : 1.24;
      const phase = t * 2.27 + x * 0.04;
      for (let row = 0; row < h - 1; row += stride) {
        const v = row / h,
          gain = smooth(v / 0.13) * smooth((1 - v) / 0.27);
        const dx =
          gain *
          (2.5 * sin(row * 0.58 - phase) +
            1.75 * cos(row * 0.91 + phase * 0.6) +
            2 * sin(row * 0.225 - 1.72 * t));
        const dy = gain * (1.25 * sin(row * 0.45 + 0.94 * phase) + 0.85 * cos(row * 1.3 - 3.45 * t));
        g.drawImage(painting, x + dx, y + row + dy, w, stride + 0.4, 0, row, w, stride + 0.4);
      }
      for (let j = 0; j < 16; j++) {
        const d = fraction(0.193 * t + j * 0.382),
          u = ((j * 19) % (w - 14)) + 8;
        const v = d * (h - 7) + 3;
        g.globalAlpha = 0.58 * sin(PI * d) ** 2;
        oval(
          g,
          u + sin(phase + u) * 3,
          v,
          3 + 4.1 * Math.abs(sin(t * 1.38 + j)),
          0.69,
          j % 4 ? '#f4dda0' : '#917841',
          0.02,
        );
      }
    });
    echo.kind = 'reflected legs';
  }
  craneWater(55, 1156, 81, 123);
  craneWater(569, 1130, 68, 100);
  function rings(x, y, max, flat, speed, k, amount = 0.94) {
    const H = max * flat + 6;
    const wash = localRegion(x - max - 4, y - H, max * 2 + 8, 2 * H, (g, t) => {
      g.translate(max + 4, H);
      // Behind each bird the elliptical strokes pass underneath its legs.
      if (x === 94 || x === 599) {
        const clip = new Path2D();
        clip.rect(-max - 4, -H, 2 * max + 8, 2 * H);
        const legs = x === 94 ? [-20, 20] : [-10, 17];
        for (const leg of legs) clip.rect(leg - 2.9, -H, 5.8, H);
        g.clip(clip, 'evenodd');
      }
      const count = spare ? 3 : 5;
      for (let j = 0; j < count; j++) {
        const p = fraction(t * speed + j / count + k);
        const size = 7 + (max - 8) * p;
        const offset = 0.17 * sin(j * 1.4 + t * 0.53) + k * 12 + j * 0.731;
        const alpha = amount * (0.76 + 0.21 * cos(1.32 * t + j)) * sin(PI * p) ** 0.83;
        g.globalAlpha = alpha;
        const cy = sin(2.9 * t + j) * 0.94;
        g.lineWidth = 1;
        for (let h = 0; h < 3; h++) {
          const a = offset + (h * TAU) / 3;
          const b = a + 1.25 + 0.47 * cos(h * 1.7 + j);
          g.beginPath();
          g.ellipse(0, cy, size, size * flat, 0, a, b);
          g.strokeStyle = '#9e8a4b';
          g.stroke();
          g.beginPath();
          g.ellipse(0, cy - 1.26, size - 0.65, size * flat - 0.61, 0, a + 0.05, b - 0.06);
          g.lineWidth = h === 0 ? 1.75 : 1.08;
          g.strokeStyle = h === 1 ? '#f9d27e' : '#ffefbe';
          g.stroke();
        }
      }
    });
    wash.kind = 'rings';
  }
  rings(94, 1156, 130, 0.192, 0.184, 0.25);
  rings(599, 1129, 109, 0.211, 0.213, 0.49);
  rings(472, 489, 99, 0.149, 0.146, 0.22, 0.77);
  rings(141, 650, 66, 0.172, 0.204, 0.57, 0.74);
  rings(521, 1260, 94, 0.143, 0.175, 0.11, 0.65);
  rings(85, 2316, 83, 0.164, 0.15, 0.71, 0.8);
  // The carp stay beneath the silk. A slow, broken current refracts the gold
  // on their scales. It never sweeps across the path or the neighbouring leaves.
  function undercurrent(x, y, w, h, phase) {
    localRegion(x, y, w, h, (g, t) => {
      if (!painting.naturalWidth) return;
      const gap = spare ? 2 : 1;
      const wind = 1.1 * t + phase;
      for (let v = 0; v < h; v += gap) {
        const d = v / h,
          weight = sin(PI * d) ** 2;
        const dx = (1.6 * sin(0.18 * v + wind) + 0.74 * sin(v * 0.43 - 2.4 * t)) * weight;
        const dy = (0.9 * cos(v * 0.11 + wind) + 0.45 * sin(v * 0.51 + t * 1.75)) * weight;
        g.globalAlpha = weight * 0.88;
        g.drawImage(painting, x + dx, y + v + dy, w, gap + 0.4, 0, v, w, gap + 0.4);
      }
      for (let i = 0; i < (spare ? 3 : 6); i++) {
        const d = fraction(i * 0.369 + phase + t * 0.19);
        const u = w * (0.18 + 0.61 * fraction(i * 0.613 + phase)) + 6 * sin(wind + i * 3.7);
        const v = h * (0.08 + 0.82 * d);
        g.globalAlpha = sin(PI * d) ** 2 * (0.37 + 0.2 * cos(t * 3.27 + i));
        oval(g, u, v, 3.6 + 4 * sin(d * PI), 0.75, '#fff1a5', -0.045);
      }
    }).kind = 'current';
  }
  undercurrent(407, 1582, 118, 80, 0.42);
  undercurrent(530, 1550, 101, 67, 0.83);
  undercurrent(606, 1479, 101, 70, 1.29);
  rings(192, 1682, 79, 0.138, 0.198, 0.39, 0.72);
  rings(52, 1737, 83, 0.209, 0.171, 0.7, 0.59);
  rings(129, 1777, 53, 0.153, 0.18, 0.2, 0.79);
  rings(193, 1829, 66, 0.146, 0.176, 0.8, 0.63);
  rings(494, 1906, 75, 0.143, 0.158, 0.92, 0.72);
  rings(570, 2068, 65, 0.157, 0.195, 0.51, 0.71);
  rings(209, 1630, 56, 0.141, 0.194, 0.62, 0.53);

  // Two floating petals. The reference includes a reed drawn across each.
  // Rebuild the contact as three surfaces: water, free petal and near reed.
  // Artwork coordinates in the small brushes below are quarter units.
  function petalPainting(left) {
    const img = document.createElement('canvas');
    img.width = left ? 420 : 332;
    img.height = 166;
    const g = img.getContext('2d');
    const path = new Path2D(
      left
        ? 'M12 92Q50 85 62 74Q76 70 108 70Q128 67 146 54C191 19 244 10 283 20C347 31 359 70 401 76C361 94 349 140 276 150Q220 159 171 141Q82 111 12 92Z'
        : 'M13 35L36 37Q71 8 130 24C184 33 194 69 235 90Q258 100 298 104L314 115C267 112 240 129 195 136C142 145 98 132 57 102Q34 81 24 48Z',
    );
    const pigment = g.createLinearGradient(5, 125, img.width - 6, 27);
    for (const [pos, colour] of [
      [0, '#b43a39'],
      [0.13, '#e08273'],
      [0.33, '#eaa08a'],
      [0.72, '#edd4a6'],
      [0.88, '#efd5af'],
      [1, '#c55242'],
    ]) {
      pigment.addColorStop(left ? 1 - pos : pos, colour);
    }
    g.fillStyle = pigment;
    g.fill(path);
    fine(g, path, '#b06a48', 1.8);
    g.save();
    g.clip(path);
    const light = g.createLinearGradient(0, 32, 0, 164);
    light.addColorStop(0, '#f6dfbb00');
    light.addColorStop(1, '#ffe2beab');
    g.fillStyle = light;
    g.fillRect(0, 0, img.width, 170);
    for (let j = -7; j <= 7; j++) {
      const p = new Path2D();
      if (left) {
        p.moveTo(30, 91);
        p.bezierCurveTo(185, 87 + j * 5, 196, 33 + j * 15, 400, 76);
      } else {
        p.moveTo(12, 34);
        p.bezierCurveTo(120, 23 + j * 16, 172, 127 + j * 5, 313, 114);
      }
      g.globalAlpha = 0.25 + 0.12 * cos(j * 0.96);
      fine(g, p, j % 3 ? '#b9544c' : '#fef2da', 1.52);
    }
    const silk = randStream(left ? 593 : 269);
    for (let j = 0; j < 7400; j++) {
      g.fillStyle = silk() > 0.54 ? '#fef3cb' : '#8c3424';
      g.globalAlpha = 0.04 + 0.12 * silk();
      g.fillRect(silk() * img.width, silk() * 162, 1.1 + 2.2 * silk(), 0.85 + 1.46 * silk());
    }
    g.restore();
    g.globalAlpha = 1;
    const edge = new Path2D(left ? 'M14 92Q62 65 158 139Q49 99 14 92' : 'M12 34Q43 31 101 104Q30 82 12 34');
    g.fillStyle = '#c43c3999';
    g.fill(edge);
    return img;
  }
  function drift(left, x, y, phase) {
    const flower = petalPainting(left);
    const clear = document.createElement('canvas');
    clear.width = 316;
    clear.height = 178;
    const q = clear.getContext('2d');
    let built = false;
    const petal = localRegion(x - 79, y - 45, 158, 89, (g, t) => {
      // Take the same silk weave from the shallows just below the petal.
      // Feather the edges once. The underlying illustration stays immutable.
      if (!built) {
        if (!painting.naturalWidth) return;
        q.save();
        q.scale(2, 2);
        const loc = left ? [81, 2869, 114, 26] : [207, 2719, 112, 32];
        q.drawImage(painting, ...loc, 0, 0, 158, 89);
        q.globalCompositeOperation = 'destination-in';
        q.translate(79, 45);
        q.scale(left ? 78 : 64, left ? 36 : 33);
        const mask = q.createRadialGradient(0, 0, 0.72, 0, 0, 1);
        mask.addColorStop(0, 'black');
        mask.addColorStop(1, 'transparent');
        q.fillStyle = mask;
        q.fillRect(-2, -2, 4, 4);
        q.restore();
        built = true;
      }
      g.drawImage(clear, 0, 0, 158, 89);
      g.translate(79, 45);
      const wave = t * 1.3 + phase;
      const u = 4.8 * sin(t * 0.73 + phase) + 1.04 * sin(2.18 * t + phase),
        v = 1.48 * sin(wave) + 0.51 * sin(wave * 2.35);
      g.save();
      g.translate(u, v);
      for (let j = 0; j < 4; j++)
        oval(g, 0, 9.2, (left ? 40 : 28) + 2 * j, 5 + j * 1.24, 'rgba(89,77,35,.064)', left ? 0.031 : -0.01);
      for (let j = 0; j < 3; j++) {
        const d = fraction(0.155 * t + j / 3 + phase);
        g.globalAlpha = sin(PI * d) * 0.85;
        g.beginPath();
        g.ellipse(0, 10, left ? 46 + 19 * d : 34 + 19 * d, 5 + 9 * d, 0, 0.22, 3.65);
        g.strokeStyle = j === 2 ? '#a09157' : '#f6e2a8';
        g.lineWidth = j === 0 ? 1.67 : 1.0;
        g.stroke();
      }
      g.globalAlpha = 1;
      g.rotate(0.034 * sin(wave - 0.32) + 0.018 * cos(t * 2.05));
      g.drawImage(flower, -flower.width / 8, -20, flower.width / 4, 41.5);
      g.restore();
      // The foreground blade moves in the wind independently of the petal.
      const breeze = 4.1 * sin(t * 2.25 + phase) + 2.1 * sin(t * 0.91 + phase);
      const blade = new Path2D();
      if (left) {
        blade.moveTo(38, -34);
        blade.quadraticCurveTo(9, -19, 2 + breeze, 13);
        blade.quadraticCurveTo(11, -16, 38, -34);
      } else {
        blade.moveTo(-66, -14.6);
        blade.quadraticCurveTo(-12 + breeze * 0.22, -9, 13.1, 36);
        blade.quadraticCurveTo(-12 + breeze * 0.22, -7.45, -66, -14.6);
      }
      g.fillStyle = left ? '#907644bd' : '#786026dc';
      g.fill(blade);
    });
    petal.kind = 'floating petals';
  }
  drift(true, 149, 2848, 1.8);
  drift(false, 281, 2679, 0.21);

  // Each rooted stem has a centreline and a soft seed head. The leaf tips and
  // grains lag behind the trunk. The biggest displacement is at the free end.
  function reeds(bx, by, w, h, stalks, key, colors) {
    const random = randStream(key);
    const parts = stalks.map(([x, y, px, py, ex, ey, bow], i) => {
      const grains = Array.from({ length: 19 }, (_, j) => [
        0.67 + (0.32 * j) / 19,
        random(),
        random(),
        0.36 + random() * 0.48,
      ]);
      const leaves = Array.from({ length: 4 }, (_, j) => [
        0.25 + 0.45 * random(),
        (j % 2 ? 1 : -1) * (0.3 + 0.44 * random()),
        random() * 0.5 + 0.6,
      ]);
      return { x, y, px, py, ex, ey, bow, grains, leaves };
    });
    const field = localRegion(bx, by, w, h, (g, t) => {
      g.translate(-bx, -by);
      for (const [i, f] of parts.entries()) {
        const { x, y, px, py, ex, ey, bow, grains, leaves } = f;
        const phase = 0.0056 * y - 0.0031 * x + i * 0.28;
        const wind = 2.51 * t + phase + 0.31 * sin(0.73 * t + phase);
        const r =
          bow * (0.76 * sin(wind - 0.9) + 0.32 * sin(1.34 * t + phase) + 0.22 * sin(3.54 * t + phase - 1.25));
        const ux = ex + r,
          uy = ey + 0.31 * r + 0.093 * bow * sin(wind - 1.2);
        const mx = px + bow * 0.16 * sin(wind),
          my = py + 0.29 * r;
        const pos = u => [
          (1 - u) ** 2 * x + 2 * (1 - u) * u * mx + u * u * ux,
          (1 - u) ** 2 * y + 2 * (1 - u) * u * my + u * u * uy,
        ];
        const direction = u =>
          Math.atan2((1 - u) * (my - y) + u * (uy - my), (1 - u) * (mx - x) + u * (ux - mx));
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(mx, my, ux, uy);
        g.quadraticCurveTo(mx + 1.8, my + 2.7, x, y);
        g.globalAlpha = 0.85;
        g.fillStyle = colors[0];
        g.fill();
        for (const [u, offset, size] of leaves) {
          const [cx, cy] = pos(u);
          const angle = direction(u) + offset + 0.073 * sin(wind - 0.32);
          const dx = 42 * size * cos(angle),
            dy = 42 * size * sin(angle);
          const fx = cx + dx + r * 0.32,
            fy = cy + dy + 6;
          g.beginPath();
          g.moveTo(cx, cy);
          g.quadraticCurveTo(cx + dx * 0.64, cy + dy * 0.39 - 6, fx, fy);
          g.quadraticCurveTo(cx + dx * 0.6 + 2, cy + dy * 0.4 - 2, cx, cy);
          g.globalAlpha = 0.75;
          g.fillStyle = colors[1];
          g.fill();
        }
        for (let j = 0; j < grains.length; j += spare ? 2 : 1) {
          const [u, v, s, a] = grains[j];
          const [cx, cy] = pos(u);
          const angle = direction(u) + (j % 2 ? 1 : -1) * (0.14 + 0.57 * v) + 0.055 * sin(wind - j * 0.12);
          const rx = (3 + s * 3) * (1.2 - 0.6 * (u - 0.66));
          g.globalAlpha = a;
          oval(g, cx + rx * cos(angle), cy + rx * sin(angle), rx, 1.03 + s * 0.52, colors[2], angle);
          oval(g, cx + rx * cos(angle) - 0.3, cy + rx * sin(angle) - 0.67, rx * 0.92, 0.31, colors[3], angle);
        }
      }
    });
    field.kind = 'reeds';
  }
  reeds(
    2,
    2407,
    352,
    385,
    [
      [28, 2739, 82, 2482, 298, 2553, 9],
      [14, 2733, 112, 2537, 234, 2626, 13],
      [39, 2752, 100, 2618, 206, 2667, 7],
    ],
    309,
    ['#4a5525', '#606330', '#9f5c26', '#e8bc62'],
  );
  reeds(
    0,
    697,
    282,
    197,
    [
      [44, 861, 120, 699, 244, 762, 9],
      [18, 831, 118, 703, 199, 744, 7],
    ],
    103,
    ['#515927', '#6d762c', '#9e6426', '#fbd483'],
  );
  reeds(
    384,
    2169,
    340,
    253,
    [
      [673, 2393, 522, 2281, 410, 2364, 8],
      [696, 2290, 583, 2139, 453, 2251, 10],
    ],
    58,
    ['#656125', '#65742d', '#a57426', '#edba56'],
  );
  reeds(
    102,
    10,
    408,
    223,
    [
      [489, 38, 306, 16, 215, 184, 8],
      [442, 43, 276, 68, 245, 208, 6.6],
    ],
    118,
    ['#736832', '#5b672f', '#968141', '#ecbf64'],
  );

  // Both birds are standing still. A blink is a brief movement of the
  // eyelid only. Their red crowns, bills, bodies and contacts stay painted.
  function eye(x, y, side, period, offset) {
    const r = localRegion(x - 5, y - 5, 10, 10, (g, t) => {
      const blink = Math.max(0, 1 - Math.abs(((t + offset) % period) - 0.15) / 0.15);
      g.translate(5, 5);
      g.rotate(-side * 0.18);
      const cover = smooth(blink);
      g.save();
      g.beginPath();
      g.ellipse(0, 0, 3.23, 2.52, 0, 0, TAU);
      g.clip();
      if (cover > 0) {
        g.fillStyle = '#887047';
        g.fillRect(-4, 2.45 - 5 * cover, 8, 6);
        g.strokeStyle = '#3f3024';
        g.lineWidth = 0.78;
        g.beginPath();
        g.moveTo(-3.6, 1.3 - cover * 2.26);
        g.quadraticCurveTo(0, 3.5 - cover * 3.65, 3.6, 1.3 - cover * 2.26);
        g.stroke();
      }
      g.globalAlpha = (1 - cover) * (0.68 + 0.27 * cos(2.1 * t + side));
      oval(g, -0.62, -0.64, 0.56, 0.43, '#ffefc4');
      g.restore();
    });
    r.kind = 'eye';
  }
  eye(176, 835.1, -1, 7.13, 0.15);
  eye(544.6, 723.8, 1, 9.15, 5.15);

  // Vein networks are painted once. Fore and hind wings hinge independently,
  // with a short stroke and a translucent second exposure during the fast beat.
  function wingMembrane(back) {
    const c = document.createElement('canvas');
    c.width = 148;
    c.height = 82;
    const g = c.getContext('2d');
    g.scale(4, 4);
    g.translate(2, 9);
    const frame = new Path2D(
      back
        ? 'M0 0C5 -2 28 -7 32 -3C33 1 27 3 23 4C10 8 8 6 0 0Z'
        : 'M0 0C14 -3 27 -5 33 -3C36 2 22 4 16 4Q11 4 0 0Z',
    );
    g.fillStyle = 'rgba(251,242,211,.53)';
    g.fill(frame);
    fine(g, frame, '#61462e', 0.55);
    g.clip(frame);
    fine(g, new Path2D('M0 0Q19 -2.6 33 -3M0 0Q19 2 34 -2M7 0Q20 3 32 1M3 0Q11 6 25 3'), '#7e542c', 0.24);
    for (let j = 3; j < 34; j += 1.7) {
      fine(g, new Path2D('M' + j + ' -6l1.8 5.5 -2.2 6'), 'rgba(100,72,42,.6)', 0.17);
    }
    oval(g, 4, 0.75, 6, 2.24, 'rgba(167,75,21,.51)');
    oval(g, 27.6, -2.72, 1.7, 0.66, '#623628');
    return c;
  }
  const vanes = [wingMembrane(false), wingMembrane(true)];
  function dragonfly(x, y, scale, dir, phase, red) {
    const r = localRegion(x - 80, y - 68, 160, 136, (g, t) => {
      const w = t + phase;
      const u = 13 * sin(0.87 * w) + 6 * cos(1.72 * w) + 3.5 * sin(2.33 * w);
      const v = 7 * cos(1.14 * w) + 4.6 * sin(2.56 * w) + 1.5 * cos(4.91 * w);
      const tilt = dir * 0.8 + 0.34 * cos(w * 0.84) + 0.18 * sin(2.14 * w);
      const still = smooth(0.5 + 0.75 * cos(0.84 * w));
      oval(g, 84 + u, 105 + 0.34 * v, 11 * scale, 1.9 * scale, 'rgba(87,72,32,.12)', 0.02);
      g.translate(80 + u, 69 + v);
      g.scale(scale, scale);
      g.rotate(tilt);
      const tones = red ? ['#592d1e', '#bb371d', '#e76a34'] : ['#183831', '#247165', '#469c8a'];
      // Project the angled abdomen towards the water.
      const abdomen = 0.98 + 0.18 * sin(1.73 * w);
      for (let i = 0; i < 10; i++) {
        const at = 4 + i * 2.71 * abdomen;
        const width = 1.6 - 0.058 * i;
        oval(g, 0.006 * at * at, at, width, 2, tones[0], -0.14);
        oval(g, 0.006 * at * at - 0.13, at - 0.28, width * 0.8, 1.62, tones[1], -0.14);
        oval(g, 0.006 * at * at - 0.46, at - 0.21, width * 0.34, 1.1, tones[2], -0.14);
      }
      for (const side of [-1, 1]) {
        g.save();
        g.scale(side, 1);
        for (const j of [1, 0]) {
          const beat = t * (spare ? 33.7 : 58.7) + j * 1.37 + side * 0.09;
          const stroke = (0.39 + 0.52 * still) * sin(beat);
          const pitch = (j ? 0.38 : -0.17) + 0.08 * stroke;
          g.save();
          g.translate(1, j ? 2.4 : -1.65);
          g.rotate(pitch);
          const reach = 0.92 - 0.21 * stroke * stroke;
          g.scale(reach, 0.87 + stroke * 0.16);
          g.globalAlpha = 0.93 - 0.16 * still;
          g.drawImage(vanes[j], -2, -9, 37, 20.5);
          if (!spare) {
            g.globalAlpha = 0.24 * still;
            g.rotate(0.116 * cos(beat));
            g.drawImage(vanes[j], -2, -9, 37, 20.5);
          }
          g.restore();
        }
        fine(g, new Path2D('M1 0L5 -1 6 -4M1 .7L5 3 6 6M1 1L4.5 6 3 9'), tones[0], 0.56);
        g.restore();
      }
      oval(g, 0, 0, 3.2, 5.66, tones[0]);
      oval(g, -0.25, -0.3, 2.65, 5, tones[1]);
      oval(g, -0.8, -1.2, 1.15, 3.73, tones[2]);
      oval(g, 0, -6.1, 3.8, 3, tones[0]);
      for (const side of [-1, 1]) {
        oval(g, 2.2 * side, -6.3, 1.76, 2.25, tones[1]);
        oval(g, 2.2 * side - 0.54, -7, 0.71, 0.77, '#fff0ad');
      }
    });
    r.kind = 'insect';
    r.density = 2;
  }
  dragonfly(103, 460, 0.66, -1, 5.7, true);
  dragonfly(574, 2364, 0.89, 1, 0.7, true);
  return still => {
    budLayer.style.visibility = still || !heads.naturalWidth ? 'visible' : 'hidden';
  };
}
