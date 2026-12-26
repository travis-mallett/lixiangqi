// 雙峰煙水 · Each stop is [pole x, pole y, portrait offset, optional lift].
// The path gives the two cubic controls between each pair of feet, then the arrival.
const scene = {
  number: 1,
  name: '雙峰煙水',
  breeze: 0.3,
  slipAt: 410,
  arrival: [609, 451],
  stops: [
    [439, 2873, 98],
    [135, 2755, -85],
    [249, 2628, -93, 97],
    [389, 2523, -93],
    [327, 2373, 99, 137],
    [534, 2207, 100],
    [117, 2002, 99, 104],
    [334, 1870, 93, 119],
    [450, 1681, 101],
    [166, 1413, -96],
    [380, 1124, -91],
    [507, 1017, 99],
    [369, 866, 103],
    [218, 620, -99],
    [521, 465, -93],
  ],
  path: [
    [356, 2801, 167, 2864],
    [213, 2725, 239, 2689],
    [308, 2588, 332, 2610],
    [457, 2417, 306, 2453],
    [366, 2300, 504, 2348],
    [481, 2121, 200, 2163],
    [264, 1990, 386, 1969],
    [412, 1849, 631, 1798],
    [205, 1629, 97, 1590],
    [287, 1363, 433, 1352],
    [422, 1056, 502, 1092],
    [265, 946, 260, 962],
    [527, 764, 127, 693],
    [382, 588, 455, 559],
    [548, 431, 571, 472],
  ],
  characterTile: 3,
  futureScale: 0.82,
};

function trail(i, [x, y], bend) {
  const d = 'M' + x + ' ' + y + 'C' + bend.join(' ');
  const [a, b, c, e, f, g] = bend;
  const point = (v, k, l, m, t) =>
    Math.round((v * (1 - t) ** 3 + 3 * k * t * (1 - t) ** 2 + 3 * l * t * t * (1 - t) + m * t ** 3) * 10) /
    10;
  const len = Math.hypot(f - x, g - y) + 40;
  const bits = [];
  let seed = 23 * i + 79;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < Math.round(len * 0.24); j++) {
    const t = rnd(),
      u = point(x, a, c, f, t),
      v = point(y, b, e, g, t);
    const dx = Math.round((rnd() - 0.5) * 23),
      dy = Math.round((rnd() - 0.5) * 9);
    const w = Math.round(2 + rnd() * rnd() * 17);
    const h = (0.5 + rnd() * 1.45).toFixed(1);
    bits.push(
      'M' +
        (u + dx - w / 2).toFixed(1) +
        ' ' +
        (v + dy).toFixed(1) +
        'l' +
        w +
        ' -.5 -' +
        (w * 0.73).toFixed(1) +
        ' ' +
        h +
        'Z',
    );
  }
  return `<g class="leg" id="leg${i + 1}"${i === 2 || i === 3 ? ' mask="url(#behindPine)"' : ''}>
 <path d="${d}" stroke="#ffedaf" stroke-width="10" opacity=".21"/>
 <path d="${d}" stroke="#dea649" stroke-dasharray="25 7 4 3 1 9 18 4 42 6 4 12" stroke-width="1.85" opacity=".76"/>
 <path d="${d}" stroke="#a96920" stroke-width=".91" opacity=".75" />
 <path d="${bits.join('')}" fill="#c28124" opacity=".89"/>
 <path d="${d}" stroke="#fff5b2" stroke-dasharray="6 7 21 27" stroke-width="1.3" transform="translate(0 -1)"/>
 </g>`;
}

const fleet = [
  {
    id: 'far-sail',
    box: [514.5, 1136, 40, 63],
    pivot: [536, 1195],
    slope: -0.229,
    water: [13, 36],
    period: 2.95,
    phase: 1.72,
    lift: 4.13,
    roll: 3.55,
    strength: 0.83,
    keel: [
      [0, 62],
      [11, 59.25],
      [17, 58.5],
      [24, 57],
      [31, 54],
      [35, 51.8],
      [40, 51.6],
    ],
    drift: 5.2,
    waves: [38, 37, 12, 0.98],
    echo: [502.5, 1182, 64, 70],
    hull: '1-4.webp',
    reflection: '1-3.png',
  },
  {
    id: 'bank-skiff',
    box: [265, 1197.3, 64, 31],
    pivot: [297, 1225],
    slope: -0.015,
    water: [6, 56],
    period: 2.84,
    phase: 4.46,
    lift: 3.1,
    roll: 2.15,
    strength: 0.7,
    keel: [
      [0, 29.2],
      [15, 28.35],
      [44, 28.35],
      [60, 27.8],
      [68, 27.7],
    ],
    drift: 2.78,
    waves: [14, 25, 10, 0.85],
    echo: [253, 1219, 88, 45],
    hull: '1-6.webp',
    reflection: '1-5.png',
  },
  {
    id: 'near-sail',
    box: [429.6, 1168, 69, 106],
    pivot: [460.8, 1268.5],
    slope: -0.236,
    water: [16, 58],
    period: 3.32,
    phase: 0.35,
    lift: 5.72,
    roll: 3.82,
    strength: 0.98,
    keel: [
      [0, 104],
      [16, 101.8],
      [26, 100.8],
      [42, 97.6],
      [53, 94],
      [59, 91],
      [69, 89.6],
    ],
    drift: 6.35,
    waves: [60, 48, 17, 1],
    echo: [417.6, 1252, 93, 112],
    hull: '1-8.webp',
    reflection: '1-7.png',
  },
  {
    id: 'fisherman',
    box: [134.9, 2214, 121, 62],
    pivot: [180, 2261],
    slope: 0.005,
    water: [15, 78],
    period: 3.14,
    phase: 2.33,
    lift: 4.8,
    roll: 2.75,
    strength: 0.86,
    keel: [
      [0, 46.2],
      [22, 45.3],
      [46, 46.2],
      [70, 45.35],
      [78, 44.4],
      [121, 44],
    ],
    drift: 5.9,
    waves: [27, 50, 15, 1],
    echo: [122.9, 2253, 145, 78],
    hull: '1-10.webp',
    reflection: '1-9.png',
  },
  {
    id: 'reed-boat',
    box: [206, 2331.2, 122, 56],
    pivot: [257, 2379],
    slope: -0.019,
    water: [17, 92],
    period: 3.22,
    phase: 3.71,
    lift: 4.02,
    roll: 2.46,
    strength: 0.92,
    keel: [
      [0, 48.5],
      [28, 47.3],
      [60, 47.1],
      [84, 46.4],
      [97, 44.3],
      [122, 44.3],
    ],
    drift: 3.28,
    waves: [17, 25, 13, 0.94],
    echo: [194, 2370, 146, 73],
    hull: '1-12.webp',
    reflection: '1-11.png',
  },
  {
    id: 'ferry',
    box: [240, 2861, 181, 71],
    pivot: [405.6, 2922.8],
    slope: -0.024,
    water: [27, 161],
    period: 3.77,
    phase: 0.69,
    lift: 0.23,
    roll: 2.38,
    strength: 1,
    keel: [
      [0, 64],
      [37, 62.2],
      [72, 62],
      [111, 60.8],
      [137, 58.9],
      [157, 56.85],
      [171, 54],
      [181, 54],
    ],
    drift: 0.21,
    waves: [76, 4, 23, 1.1],
    echo: [228, 2910, 205, 106],
    hull: '1-14.webp',
    reflection: '1-13.png',
  },
];

// Keep the resting pose, wake, reflection and moving hull in a single frame.
// Their view and clipping come from the same dimensions as the painted boat.
function stillFleet() {
  const layer = document.getElementById('vessels');
  function place(node, [x, y, w, h], [l = 0, t = 0, u = width, v = height] = []) {
    Object.assign(node.style, {
      left: ((x - l) * 100) / u + '%',
      top: ((y - t) * 100) / v + '%',
      width: (w * 100) / u + '%',
      height: (h * 100) / v + '%',
    });
  }
  function still(id, src, bounds, parent, outer) {
    const img = new Image();
    img.id = id;
    img.draggable = false;
    img.alt = '';
    img.src = src;
    place(img, bounds, outer);
    parent.append(img);
    return img;
  }
  const geese = still('wild-geese', '1-2.png', [35, 62, 407, 177], layer);
  for (const b of fleet) {
    const [x, y, w, h] = b.box,
      [left, right, depth] = b.waves,
      [l, t, u, v] = b.echo;
    const top = Math.min(y - 18, t - 32 - Math.ceil(depth * 1.4));
    b.surface = [l - left - 15, top, u + left + right + 30, t + v + 34 - top];
    const root = document.createElement('div');
    root.className = 'vessel';
    root.id = b.id;
    place(root, b.surface);
    if (b.id === 'ferry') {
      // The end of the mooring is nearer than the ripples.
      root.style.clipPath =
        'inset(0 ' + ((b.surface[0] + b.surface[2] - 408.3) * 100) / b.surface[2] + '% 0 0)';
    }
    layer.append(root);
    b.stillReflection = still(b.id + '-reflection', b.reflection, b.echo, root, b.surface);
    b.stillHull = still(b.id + '-hull', b.hull, [x, y, w, h], root, b.surface);
  }
  return geese;
}
async function installLandscape() {
  const motionAmount = 0.3,
    waterMotion = 0.5;
  const geese = stillFleet();
  await Promise.allSettled([...document.querySelectorAll('#vessels img')].map(img => img.decode()));
  // The banks sit in recesses of the painting. Each pass thins as it rises.
  // Generate each ragged wash once. No filters or pixel reads in the frame loop.
  function inkSeed(n) {
    return () => (n = (n * 16807) % 2147483647) / 2147483647;
  }
  function mistWash(w, h, seed) {
    const tex = document.createElement('canvas');
    tex.width = w;
    tex.height = h;
    const g = tex.getContext('2d'),
      ink = g.createImageData(w, h),
      a = ink.data;
    const rnd = inkSeed(seed);
    const field = Float32Array.from({ length: 128 * 128 }, rnd);
    const value = (x, y) => field[((y & 127) << 7) + (x & 127)];
    function noise(x, y) {
      const i = Math.floor(x),
        j = Math.floor(y),
        u = smooth(x - i),
        v = smooth(y - j);
      return (
        (1 - v) * ((1 - u) * value(i, j) + u * value(i + 1, j)) +
        v * ((1 - u) * value(i, j + 1) + u * value(i + 1, j + 1))
      );
    }
    for (let x = 0; x < w; x++) {
      const u = x / w,
        edge = sin(PI * u) ** 1.35;
      const line = 0.5 + 0.25 * (noise(u * 6, 39) - 0.5) + 0.08 * sin(8 * u);
      for (let y = 0; y < h; y++) {
        const v = y / h,
          p = 4 * (y * w + x);
        const eddy = noise(u * 9, v * 4) - 0.5;
        const a1 = u + eddy * 0.046,
          a2 = v + eddy * 0.2;
        const ink1 = noise(7 * a1, 6 * a2),
          ink2 = noise(16 * a1, 12 * a2);
        const density =
          0.51 * ink1 + 0.3 * ink2 + 0.13 * noise(32 * a1, 21 * a2) + 0.06 * noise(75 * u, 49 * v);
        const b = (v - line + 0.14 * (ink2 - 0.5) + 0.14 * eddy) / (0.067 + 0.17 * ink1);
        const wash = edge * smooth(6 * Math.min(v, 1 - v)) * Math.exp(-b * b);
        a[p] = 255;
        a[p + 1] = 253;
        a[p + 2] = 249;
        a[p + 3] = 255 * wash * (0.09 + 0.91 * smooth((density - 0.23) * 1.87));
      }
    }
    g.putImageData(ink, 0, 0);
    return tex;
  }
  function mountainMist(x, y, w, h, slant, seed) {
    const layers = [0, 1, 2].map(j => {
      const span = Math.round(w * [0.71, 0.56, 0.65][j]);
      return {
        tex: mistWash(span, Math.round(h * [0.47, 0.33, 0.41][j]), seed + 1153 * j),
        span,
        period: [18.4, 13.7, 16.1][j] + (seed % 5) * 0.37,
        phase: [0.36, 0.69, 0.09][j] + (seed % 7) * 0.017,
      };
    });
    const bank = localRegion(x, y, w, h, (g, t) => {
      for (let j = 0; j < layers.length; j++) {
        const { tex, span, period, phase } = layers[j],
          f = fraction(t / period + phase);
        // Depth changes the speed and the angle of the three currents.
        const cx = span * 0.5 + (w - span) * f,
          cy = h * ([0.48, 0.64, 0.4][j] + 0.12 * (0.5 - f) + 0.026 * sin(7 * f + j));
        g.save();
        g.translate(cx, cy);
        g.transform(1, slant * (1 - 0.15 * j), 0, 1, 0, 0);
        g.globalAlpha = [0.7, 0.6, 0.57][j] * smooth(f / 0.28) * smooth((1 - f) / 0.29);
        g.drawImage(tex, -span / 2, -tex.height / 2);
        g.restore();
      }
    });
    bank.kind = 'mist';
  }
  mountainMist(221, 266, 426, 192, -0.235, 317);
  mountainMist(389, 566, 335, 186, -0.144, 649);
  mountainMist(-48, 962, 403, 186, 0.116, 1013);
  mountainMist(371, 1333, 353, 186, -0.225, 1493);
  mountainMist(459, 1511, 271, 127, -0.22, 1867);

  // A separate stroke for each leaf, culm and ear. The base of every stroke
  // stays on the bank. A travelling gust reaches the tips after the lower stem.
  function reedBank(top, width, height, ears, seed) {
    const rand = inkSeed(seed),
      stems = [];
    for (const [bx, by, x, y, size, colour] of ears) {
      const phase = by * 0.0056 - bx * 0.0031;
      const plumes = Array.from({ length: 7 }, (_, i) => [
        0.12 + i * 0.13,
        0.4 + rand() * 0.45,
        rand() * 0.42 + 0.65,
      ]);
      stems.push({ bx, by: by - top, x, y: y - top, size, phase, plumes, colour, lag: 0.26 + rand() * 0.38 });
      for (let j = 0; j < (spare ? 2 : 4); j++) {
        const X = bx + rand() * 15 - 9,
          Y = by - top + rand() * 7 - 5,
          L = (by - y) * (0.33 + 0.47 * rand());
        stems.push({
          bx: X,
          by: Y,
          x: X + L * (rand() * 0.62 + 0.25),
          y: Y - L,
          phase: phase + rand() * 0.5,
          lag: rand() * 0.5,
          size: 0.65 + 1.1 * rand(),
          colour: j % 3 === 1 ? 2 : 0,
        });
      }
    }
    const bank = localRegion(0, top, width, height, (g, t) => {
      const gust = 0.8 + 0.18 * sin(t * 1.23 + top * 0.0056) + 0.095 * sin(t * 0.56);
      for (const s of stems) {
        const { bx, by, x, y, phase, lag, size, plumes, colour } = s;
        const length = by - y,
          dx = x - bx;
        const wind = t * 2.51 + phase + 0.31 * sin(t * 0.73 + phase);
        const sway = sin(wind - lag) + 0.25 * sin(wind * 1.67 - 0.83 - lag) + 0.12 * sin(4.1 * t - 2 * lag);
        const bend = length * 0.099 * gust * sway;
        const reach = x + bend,
          tip = y + ((bend * dx) / length) * 0.47;
        const mid = bx + 0.17 * dx + length * 0.013 * sin(wind) * gust;
        const rise = by - length * 0.89;
        g.fillStyle = ['#4c4037', '#b78049', '#8a7054'][colour];
        g.globalAlpha = plumes ? 0.51 : 0.37;
        g.beginPath();
        g.moveTo(bx, by);
        g.quadraticCurveTo(mid - size * 0.48, rise, reach, tip);
        g.lineTo(reach + size * 0.64, tip + size * 0.65);
        g.quadraticCurveTo(mid + size * 0.51, rise + size * 0.4, bx, by);
        g.fill();
        if (!plumes) {
          // A bowed, tapering leaf turns down again at its free end.
          g.beginPath();
          g.moveTo(reach, tip);
          const end = reach + length * 0.31;
          g.quadraticCurveTo(end - 2, tip - length * 0.11, end, tip + length * 0.14);
          g.quadraticCurveTo(end - 3, tip - length * 0.03 + size, reach, tip);
          g.fill();
          continue;
        }
        g.save();
        g.translate(reach, tip);
        g.rotate(-0.68 + 0.086 * sway + (dx / length) * 0.14 + 0.05 * sin(wind - lag * 2));
        g.scale(1, 1 + 2.4 * (lag - 0.43));
        const len = size * 20;
        g.globalAlpha = 0.65;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(len * 0.74, -4 * size, len, 1.8 * size);
        g.quadraticCurveTo(len * 0.76, -2 * size, 0, 1.1 * size);
        g.fill();
        for (const [f, drop, tone] of plumes) {
          const u = len * f,
            v = (10 * f * f - 8 * f) * size;
          const l = (0.47 + 0.66 * (1 - f)) * size * drop * 1.22;
          g.globalAlpha = 0.63 * tone;
          g.beginPath();
          g.moveTo(u - 1, v + 0.2);
          g.quadraticCurveTo(u + 5 * l, v - 1.1 * l, u + 6 * l, v + 6 * l);
          g.quadraticCurveTo(u + 3.6 * l, v + 2.7 * l, u - 1, v + 1.2 * l);
          g.fill();
        }
        g.restore();
      }
    });
    bank.kind = 'reeds';
  }
  // The furthest ears lean toward the angler but stop short of the skiff.
  reedBank(
    2158,
    148,
    109,
    [
      [-12, 2249, 6, 2194, 1, 2],
      [-4, 2242, 20, 2188, 0.89, 1],
      [4, 2248, 29, 2207, 0.8, 0],
      [17, 2244, 43, 2207, 1.2, 1],
      [21, 2253, 55, 2215, 0.92, 2],
      [41, 2242, 70, 2218, 0.78, 1],
      [48, 2253, 87, 2221, 0.86, 1],
      [66, 2252, 96, 2230, 0.73, 0],
      [78, 2250, 106, 2230, 0.76, 1],
    ],
    538,
  );
  reedBank(
    2230,
    251,
    151,
    [
      [-9, 2340, 24, 2280, 0.98, 2],
      [8, 2342, 48, 2273, 0.85, 1],
      [19, 2341, 56, 2278, 1.05, 0],
      [35, 2348, 73, 2269, 1.18, 1],
      [42, 2339, 83, 2280, 0.96, 2],
      [58, 2350, 94, 2273, 1.3, 1],
      [67, 2335, 112, 2268, 0.93, 1],
      [69, 2348, 103, 2296, 0.84, 0],
      [82, 2346, 124, 2284, 1.13, 1],
      [98, 2355, 131, 2305, 0.98, 0],
      [106, 2351, 150, 2296, 0.93, 1],
      [122, 2359, 153, 2315, 0.9, 2],
      [135, 2359, 176, 2308, 1, 1],
      [145, 2357, 184, 2324, 0.8, 0],
      [160, 2354, 196, 2321, 1.06, 1],
      [176, 2356, 210, 2334, 0.89, 2],
      [183, 2354, 220, 2332, 0.69, 1],
    ],
    1608,
  );

  // All distances here are painting units. Slightly increase the heave and the
  // stroke weight on narrow displays so they survive the width-fit resampling.
  function narrow() {
    return 1 - smooth((scale - 0.44) / 0.56);
  }
  function pose(b, t) {
    const mobile = narrow();
    const a = (TAU * t) / b.period + b.phase;
    const cross = 2.71 * t - 0.008 * b.pivot[0] + 0.006 * b.pivot[1];
    const envelope = 1 + 0.115 * sin(0.61 * t + b.phase);
    const primary = a + 0.16 * sin(0.71 * t + 0.3 * b.phase);
    // Pitch leads the vertical crest. Shorter cross waves disturb the main
    // swell; a slower lateral current rocks the mast through a wider arc.
    const rise =
      0.85 *
      b.lift *
      (1 + 0.46 * mobile) *
      (envelope * sin(primary) + 0.185 * sin(cross) + 0.085 * cos(0.85 * t + b.phase));
    const pitch =
      ((b.roll * PI) / 180) *
      (1 + 0.29 * mobile) *
      (envelope * cos(primary - 0.29) + 0.17 * cos(cross + 0.33) + 0.12 * sin(0.67 * t));
    const sway =
      b.drift * (1 + 0.29 * mobile) * (0.67 * cos(primary - 0.55) + 0.77 * sin(0.78 * t + b.phase * 1.5));
    return { rise: rise * motionAmount, pitch: pitch * motionAmount, sway: sway * motionAmount, primary };
  }

  // A tapered ink stroke following a quadratic arc. The light lip and darker
  // trough remain legible on both the white river and the reflected ink.
  function brush(g, ax, ay, mx, my, bx, by, weight, color, alpha) {
    if (alpha < 0.012) return;
    g.globalAlpha = Math.min(1, alpha);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(ax, ay);
    g.quadraticCurveTo(mx, my - weight, bx, by);
    g.quadraticCurveTo(mx + 0.13 * (bx - ax), my + weight, ax, ay);
    g.closePath();
    g.fill();
  }
  function lip(g, x, y, mx, my, ex, ey, thick, alpha, tone) {
    brush(g, x, y, mx, my, ex, ey, thick, tone, alpha);
    const k = thick * 0.84;
    brush(g, x + 1, y - k, mx, my - k, ex - 1, ey - k, thick * 0.82, '#fffef6', alpha * 1.66);
  }
  function contact(b, u) {
    const a = b.keel;
    for (let i = 1; i < a.length; i++) {
      if (a[i][0] >= u) {
        const p = a[i - 1],
          q = a[i];
        return b.box[1] + p[1] + ((q[1] - p[1]) * (u - p[0])) / (q[0] - p[0]);
      }
    }
    return b.box[1] + a[a.length - 1][1];
  }
  // Disturbances leave alternate ends of the hull on different parts of the
  // swell. Remember (analytically) where the end was at emission so that older
  // waves propagate in water space instead of sticking to the moving artwork.
  function disturbances(g, b, t, boost) {
    const [l, r, depth, power] = b.waves;
    const [x] = b.box,
      [px, py] = b.pivot;
    const span = b.water[1] - b.water[0];
    const beat = b.period * 0.52;
    for (let side = 0; side <= 1; side++) {
      const s = side ? 1 : -1,
        reach = side ? r : l;
      if (reach < 7) continue;
      const u = b.water[side],
        root = x + u,
        level = contact(b, u);
      const cycle = t / beat + b.phase / PI - (side ? 0.34 : 0.04);
      const count = spare ? 2 : 3;
      for (let n = 0; n < count; n++) {
        const stamp = Math.floor(cycle) - n;
        const age = cycle - stamp;
        const k = age / (spare ? 2 : 2.52);
        if (k >= 1) continue;
        const jitter = sin(stamp * 12.988 + b.phase * 7.48);
        const past = pose(b, t - age * beat);
        const bornX = root + past.sway - (level - py) * past.pitch;
        const bornY = level + past.rise + (root - px) * past.pitch;
        const spread = 1 - (1 - k) * (1 - k);
        const f = waterMotion * spread;
        const dx = reach * (0.12 + 0.84 * f) * (0.95 + 0.08 * jitter);
        const dy = depth * (0.16 + 0.89 * f);
        const cx = bornX + (x + (b.water[0] + b.water[1]) * 0.5 - root) * 0.19 * f;
        const cy = bornY + (level - bornY) * 0.59 * spread + 1.1 * f;
        const outer = cx + s * dx;
        const near = cx - s * span * (0.1 + 0.18 * f);
        const extent = dy * (0.89 + 0.09 * jitter);
        const a = smooth(k / 0.105) * (1 - smooth((k - 0.2) / 0.8)) * power * (0.92 + 0.09 * jitter);
        const thick = (2.24 - 0.45 * f) * boost;
        // Break the arc before its far end. The foreshortened crest is
        // strongest on the front, with a faint return behind the bow.
        lip(
          g,
          near,
          cy + extent,
          outer + s * 1.8,
          cy + dy,
          s * -0.7 + outer,
          cy - 0.3 * dy,
          thick,
          0.77 * a,
          '#756148',
        );
        lip(
          g,
          outer - s * 2.6,
          cy + 0.18 * dy,
          outer - s * 1.8,
          cy - 0.5 * dy,
          cx - s * span * 0.05,
          cy - 0.46 * dy,
          thick * 0.83,
          0.53 * a,
          '#ab8e64',
        );
        lip(
          g,
          near - s * (span * 0.19 + dx * 0.13),
          cy + extent * 1.24,
          cx + s * dx * 0.1,
          cy + dy * 1.38,
          outer - s * dx * 0.3,
          cy + extent * 1.12,
          thick * 0.89,
          a * 0.66,
          '#a98753',
        );
        if (!spare) {
          const off = s * (3.7 + 3.7 * f);
          brush(
            g,
            outer + off,
            cy + dy * 0.39,
            outer + off,
            cy + dy * 0.88,
            outer - s * dx * 0.54,
            cy + dy * 1.05,
            thick * 0.58,
            '#705f4b',
            a * 0.37,
          );
        }
      }
    }
  }
  // Reflections have their own horizontal wave field. Reserve the first few
  // pixels at the keel for contact, then stretch and split the reflected image.
  // The displacement travels through the image, not with the hull's pitch.
  function reflected(g, b, img, t, p, boost) {
    const [x, y, w, h] = b.echo;
    const [px, py] = b.pivot;
    const plane = py - y;
    const unit = img.naturalHeight / h;
    const swell = 3.46 * t + 0.021 * px;
    const mobile = narrow();
    const step = spare ? 3.1 : 1.9;
    const tight = b.id === 'bank-skiff' || b.id === 'far-sail';
    const amp = (tight ? 6.4 : 9.8) * (1 + 0.28 * mobile);
    const span = b.water[1] - b.water[0];
    const mid = (b.water[0] + b.water[1]) * 0.5 + b.box[0] - x;
    const reach = h - plane;
    g.save();
    g.translate(px + p.sway, py + p.rise);
    g.rotate(p.pitch);
    g.translate(x - px, y - py);
    // Sample the source in reverse from regular screen-space bands. This
    // avoids gaps even where a reflected batten folds back across itself.
    const viewMatrix = g.getTransform();
    const { a: A, b: B, c: C, d: D, e: E, f: F } = viewMatrix;
    function offset(z) {
      const depth = smooth((z + 1.8) / Math.min(31, reach * 0.58));
      const k = z * 0.263 - swell + 0.52 * sin(z * 0.099 + t);
      return (
        waterMotion *
        (0.9 + amp * depth) *
        (0.76 * sin(k) +
          0.28 * cos(z * 0.53 + t * 2.32 + b.phase) +
          0.33 * sin(z * 0.17 - t * 1.41 + p.primary * 0.22))
      );
    }
    let next = offset(-plane);
    for (let v = 0; v < h + 8; v += step) {
      const z = v - plane;
      const depth = smooth((z + 1.8) / Math.min(31, reach * 0.58));
      const k = z * 0.263 - swell + 0.52 * sin(z * 0.099 + t);
      const cross = cos(z * 0.53 + t * 2.32 + b.phase);
      const jog = sin(z * 0.17 - t * 1.41 + p.primary * 0.22);
      const shift = next;
      next = offset(z + step);
      const src =
        v - waterMotion * depth * (3.8 * cos(k) + 1.69 * cross + 2.2 * jog + z * 0.074 * sin(swell * 0.64));
      if (src >= h) continue;
      const ht = Math.min(h - src, step + 0.25);
      const shear = waterMotion * depth * (0.078 * cos(k) - 0.064 * cross);
      const crest = smooth((cos(k + 0.37) - 0.51) / 0.48);
      g.globalAlpha = (0.92 + 0.07 * cross * waterMotion) * (1 - waterMotion * depth * 0.64 * crest);
      g.drawImage(
        img,
        0,
        src * unit,
        img.naturalWidth,
        ht * unit,
        shift - w * shear * 0.5,
        v,
        w * (1 + shear),
        ht,
      );
    }
    g.setTransform(viewMatrix);
    // Interrupted ink and white edges sweep across the reflected sails.
    // Thin parts of the reflection appear and disappear behind each crest.
    const bands = spare ? 4 : 6;
    for (let j = 0; j < bands; j++) {
      const cycle = t * 0.27 + j / bands + b.phase;
      const f = fraction(cycle);
      const z = reach * f * 0.94,
        cy = plane + z;
      const energy = waterMotion * sin(PI * f) ** 0.88 * (1 - 0.44 * f);
      const wave = j * 2.4 + t * 2.4 + b.phase;
      const cx = mid + span * 0.19 * sin(wave * 0.46) + sin(wave) * 7;
      const len = (0.3 + 0.16 * sin(wave * 0.84)) * span + 3;
      const slope = 1.45 * sin(wave * 0.57);
      const thick = boost * (1.95 + 0.62 * sin(wave)) * (1 - 0.35 * f);
      brush(g, cx - len, cy + slope, cx, cy + 1.4, cx + len, cy - slope, thick, '#524635', energy * 0.71);
      brush(
        g,
        cx - len * 0.86,
        cy - 1 + slope,
        cx,
        cy - thick * 0.96,
        cx + len * 1.21,
        cy - 1.7 - slope,
        thick * 1.28,
        '#fffdf8',
        energy * 0.99,
      );
      if (!spare)
        brush(
          g,
          cx - len * 0.5,
          cy + 3,
          cx + 3,
          cy + 2.4,
          cx + len * 0.82,
          cy + 1.8,
          thick * 0.45,
          '#ae8245',
          energy * 0.64,
        );
    }
    g.restore();
  }
  // Scattered wind strokes spread into the gaps between the hulls. Their
  // direction follows the river. A trough moves up and down the same reach
  // while individual flecks change length with the light on the water.
  function riffle(g, b, t, boost) {
    const [l, r, depth, power] = b.waves;
    const left = b.box[0] + b.water[0] - l;
    const right = b.box[0] + b.water[1] + r;
    const width = right - left;
    const amplitude = b.id === 'ferry' ? 1.14 : 1;
    const num = spare ? 8 : 18;
    for (let j = 0; j < num; j++) {
      const index = j + 7 * b.phase;
      const v = fraction(0.41 + index * 0.381966);
      const y = b.pivot[1] + (v * 3.25 - 0.66) * depth;
      const speed = 0.216 + 0.027 * sin(index * 17.1);
      const f = fraction(t * speed + index * 0.739);
      const strength = waterMotion * sin(PI * f) ** 1.25 * (0.63 + 0.28 * sin(index * 2.12)) * power;
      const length = width * (0.044 + 0.075 * (0.5 + 0.5 * cos(index * 9.31)));
      const cx = left + width * (0.15 + 0.7 * fraction(index * 2.532088)) + (f - 0.5) * 22;
      const cy = y + (f - 0.5) * depth * 0.89;
      const weight = (1.66 + 0.51 * cos(index * 8.22)) * boost;
      lip(
        g,
        cx - length,
        cy + 0.45,
        cx + length * 0.14,
        cy + 0.4 * sin(f * PI + index),
        cx + length,
        cy - 0.7,
        weight * amplitude,
        0.66 * strength,
        j % 3 ? '#a9875d' : '#6d6555',
      );
    }
  }
  function rig(b) {
    const [x, y, w, h] = b.surface;
    const img = b.stillHull;
    const reflection = b.stillReflection;
    const root = img.parentElement;
    const draw = (g, t) => {
      if (!img.naturalWidth || !reflection.naturalWidth) return;
      if (img.style.visibility !== 'hidden') {
        img.style.visibility = reflection.style.visibility = 'hidden';
      }
      const p = pose(b, t);
      const boost = 1 + 0.44 * narrow();
      g.translate(-x, -y);
      riffle(g, b, t, boost);
      reflected(g, b, reflection, t, p, boost);
      disturbances(g, b, t, boost);
      const [px, py] = b.pivot;
      const [a, z] = b.water;
      const coverage = z - a;
      g.translate(px + p.sway, py + p.rise);
      g.rotate(p.pitch);
      g.translate(-px, -py);
      for (let j = 0; j < 6; j++) {
        const u = a + (coverage * (j + 0.5)) / 6;
        const wake = waterMotion * 1.18 * sin(3.4 * t + b.phase + j);
        const cx = b.box[0] + u + wake * 1.2;
        const cy = contact(b, u) + 1.4 + 0.48 * wake;
        const step = coverage * 0.135;
        lip(
          g,
          cx - step,
          cy + 0.65,
          cx,
          cy + 0.18 * wake,
          cx + step,
          cy - 0.44,
          boost * 1.48,
          0.54 * b.waves[3],
          '#554635',
        );
      }
      // Commit the hull in the same pass as its wake. One culling decision and
      // one composited layer keep the two visible together in short viewports.
      g.globalAlpha = 1;
      g.drawImage(img, ...b.box);
      // A thin wash on the wet side of the waterline interrupts the
      // silhouette as the boat comes down into the swell.
      for (let j = 0; j < 3; j++) {
        const u = a + coverage * (0.18 + 0.29 * j);
        const hx = b.box[0] + u + waterMotion * 2.3 * sin(p.primary * 1.5 + j);
        const hy = contact(b, u) - 0.9 + waterMotion * sin(3.3 * t + j + b.phase) * 0.85;
        const r = coverage * (0.105 + waterMotion * 0.036 * sin(p.primary + j));
        lip(
          g,
          hx - r,
          hy + 0.75,
          hx,
          hy + 0.65,
          hx + r,
          hy - 0.78,
          1.19 * boost,
          0.6 + 0.24 * sin(p.primary + j),
          '#75634a',
        );
      }
    };
    const part = localRegion(x, y, w, h, draw);
    part.onRelease = () => {
      img.style.visibility = reflection.style.visibility = 'visible';
    };
    part.density = 2;
    part.canvas.style.cssText = 'inset:0;width:100%;height:100%';
    root.insertBefore(part.canvas, img);
    b.moving = part.canvas;
  }

  // Long shallow ripples in the open reaches do not follow the boats or the route.
  // The wash thins with distance. Leave broad areas of untouched paper between groups.
  function reach(x, y, w, h, phase, strength) {
    localRegion(x, y, w, h, (g, t) => {
      const boost = 1 + 0.52 * narrow();
      const segments = spare ? 5 : 9;
      for (let i = 0; i < segments; i++) {
        const seed = phase + i * 5.7;
        const flow = fraction(t * (0.237 + 0.023 * sin(seed)) + phase + 0.381966 * i);
        const energy = sin(flow * PI) ** 1.5;
        const wave = t * 1.47 + seed;
        const cx = w * (0.5 + 0.21 * sin(seed * 3.31) + 0.06 * cos(wave * 0.48));
        const cy = h * (0.19 + 0.62 * flow + 0.04 * sin(wave));
        const len = w * (0.047 + 0.137 * energy * (0.67 + 0.32 * sin(seed * 2.4)));
        const bend = 1.78 * sin(wave);
        const thickness = (1.95 + 0.49 * sin(seed * 4.1)) * boost;
        const alpha = waterMotion * strength * energy * (1.16 + 0.24 * cos(seed));
        lip(
          g,
          cx - len,
          cy + 0.23 * bend,
          cx,
          cy + bend,
          cx + len,
          cy - 0.47 * bend,
          thickness,
          alpha,
          i % 3 ? '#a28a6b' : '#726c61',
        );
        if (i % 2 === 0) {
          brush(
            g,
            cx - len * 0.36,
            cy + 3.3,
            cx + len * 0.06,
            cy + 3 + bend,
            cx + len * 1.23,
            cy + 2.1,
            thickness * 0.7,
            '#987855',
            alpha * 0.74,
          );
        }
      }
    });
  }
  reach(471, 1031, 193, 61, 1.15, 0.54);
  reach(79, 1255, 153, 49, 0.32, 0.38);
  reach(266, 2209, 195, 69, 0.65, 0.36);
  reach(492, 2234, 215, 61, 3.71, 0.51);
  reach(96, 2374, 135, 41, 1.35, 0.34);
  reach(151, 2620, 181, 76, 2.45, 0.43);
  reach(25, 2741, 230, 72, 2.17, 0.5);
  reach(260, 2686, 193, 75, 3.13, 0.35);

  // Quiet water between the pine point and the village wharf.
  reach(140, 1444, 168, 73, 1.4, 0.45);
  reach(263, 1591, 139, 61, 3.72, 0.47);
  reach(363, 1706, 257, 63, 1.45, 0.59);
  reach(173, 1872, 197, 67, 2.57, 0.6);
  reach(35, 2013, 184, 62, 0.76, 0.51);
  reach(460, 2189, 239, 58, 3.76, 0.39);
  fleet.forEach(rig);

  // Water passes through the painted arch, separates at the rocks and
  // accelerates down the ledges before spreading across the pool.
  const underpass = new Path2D(
    'M543 1000 Q550 978 566 980 Q587 977 593 1000 L579 1004 L576 1008 L564 1011 L558 1011 L547 1013 L533 1011 L545 1005 L551 1004 Z',
  );
  const runout = new Path2D(
    'M512 1025Q522 1021 538 1022L546 1020 553 1022 559 1019 568 1025 574 1024 572 1029Q569 1027 563 1028Q559 1032 562 1036L570 1038 576 1043 487 1047 501 1027Z',
  );
  const stepsOfWater = [
    [557, 1003, 536, 1007, 529, 1010, 525, 1023, 3.6],
    [562, 1005, 540, 1009, 535, 1011, 530, 1025, 4.4],
    [568, 1001, 548, 1008, 541, 1011, 535, 1024, 3.05],
    [571, 1002, 550, 1009, 548, 1011, 541, 1025, 4.25],
    [572, 1004, 555, 1009, 554, 1010, 546, 1025, 3.85],
    [576, 1003, 559, 1009, 559, 1010, 553, 1022, 3.65],
    [577, 1005, 574, 1009, 576, 1017, 570, 1026, 1.95],
  ].map(([ax, ay, bx, by, cx, cy, dx, dy, r], index) => {
    const at = t => {
      const v = 1 - t;
      return [
        v * v * v * ax + 3 * v * v * t * bx + 3 * v * t * t * cx + t * t * t * dx,
        v * v * v * ay + 3 * v * v * t * by + 3 * v * t * t * cy + t * t * t * dy,
      ];
    };
    return { r, dx, dy, index, at };
  });
  localRegion(475, 976, 129, 77, (g, t) => {
    g.translate(-475, -976);
    const ink = '#746e62',
      foam = '#fffefa';
    g.save();
    g.clip(underpass);
    // Receding ripples become broader as they reach the bridge lip.
    for (let j = 0; j < 9; j++) {
      const p = fraction(0.565 * t + j * 0.38197);
      const x = 583 - 23 * p + 7 * sin(j * 1.76),
        y = 987 + 21 * p * (0.8 + 0.2 * p) + 1.7 * sin(j * 2.44);
      const a = sin(PI * p) * 0.55 * waterMotion;
      lip(g, x - 14, y + 0.6, x - 4, y - 2.5, x + 10, y - 0.7, 1.68 + 0.78 * p, a, ink);
    }
    g.restore();
    for (const { r, dx, dy, index: i, at } of stepsOfWater) {
      const count = spare ? 3 : 5;
      for (let j = 0; j < count; j++) {
        const phase = fraction(t * (1.08 + i * 0.052) + j / count + i * 0.41);
        const front = phase * (0.56 + 0.44 * phase);
        const [x0, y0] = at(Math.max(0, front - 0.27 - 0.14 * phase)),
          [x1, y1] = at(Math.max(0, front - 0.15)),
          [x2, y2] = at(front);
        const lay = r * 0.46 * sin(i * 2.6 + j * 4.1 + t * 0.93);
        const a = Math.min(1, phase * 6, (1 - phase) * 8);
        const side = (j % 2 ? 0.35 : 0.26) * r;
        g.beginPath();
        g.moveTo(x0 + lay, y0);
        g.quadraticCurveTo(x1 + lay - side, y1, x2 + lay, y2);
        g.quadraticCurveTo(x1 + lay + side, y1 + 1.65, x0 + lay, y0);
        g.globalAlpha = 0.93 * a * waterMotion;
        g.fillStyle = j % 3 === 0 ? '#797267' : foam;
        g.fill();
        g.lineWidth = 1.2;
        g.strokeStyle = g.fillStyle;
        g.stroke();
      }
      for (let j = 0; j < (spare ? 3 : 6); j++) {
        const a = fraction(t * 1.64 + 0.36 * i + 0.57 * j);
        const x = dx + (j % 2 ? 1 : -1) * (1 + sin(j * 2.2) + a * 4.4),
          y = dy - 5.2 * sin(a * PI) + 3.3 * a;
        g.globalAlpha = 0.86 * sin(a * PI) * waterMotion;
        g.fillStyle = foam;
        g.beginPath();
        g.ellipse(x, y, 0.67 + 1.3 * a, 0.7 + a, 0, 0, TAU);
        g.fill();
      }
    }
    g.save();
    g.clip(runout);
    for (let i = 0; i < 13; i++) {
      const a = fraction(t * 0.68 + i * 0.38197);
      const x = 535 + 16 * sin(i * 2.42) - a * 25,
        y = 1021 + a * 21;
      const w = 4 + a * 15;
      lip(
        g,
        x - w,
        y - 1,
        x - 6,
        y + 3,
        x + w,
        y + 1,
        2.25 - 0.66 * a,
        0.72 * sin(PI * a) * waterMotion,
        i % 2 ? ink : '#a39480',
      );
    }
    g.restore();
  });

  // Light caught by falling water accelerates down each channel. Pools release
  // diffuse vapour in several directions, independently of the silk and river.
  const cascades = [
    [163, 693, 171, 718, 181, 791, 182, 838, 4.6],
    [127, 698, 130, 712, 141, 798, 140, 837, 2.5],
    [102, 854, 116, 901, 112, 1000, 124, 1085, 5.7],
    [128, 944, 156, 953, 152, 1040, 171, 1085, 3.3],
    [187, 978, 210, 1000, 201, 1051, 213, 1090, 2.6],
    [283, 800, 295, 817, 297, 868, 307, 893, 2.35],
  ];
  function riverFall(x, y, w, h, indexes) {
    const channels = indexes.map(n => {
      const [a, b, c, d, e, f, l, m, r] = cascades[n];
      const point = (p, q, u, v, t) =>
        p * (1 - t) ** 3 + 3 * q * t * (1 - t) ** 2 + 3 * u * (1 - t) * t * t + v * t ** 3;
      const path = Array.from({ length: 129 }, (_, k) => {
        const t = k / 128;
        return [point(a, c, e, l, t) - x, point(b, d, f, m, t) - y];
      });
      return { path, n, r, bottom: [l - x, m - y] };
    });
    localRegion(x, y, w, h, (g, t) => {
      g.lineCap = 'round';
      for (const {
        path,
        n,
        r,
        bottom: [cx, cy],
      } of channels) {
        for (let j = 0; j < (spare ? 5 : 11); j++) {
          const f = fraction(t * (0.49 + 0.032 * (j % 4)) + j * 0.618 + n * 0.17);
          const k = Math.floor((0.59 * f + 0.41 * f * f) * 118);
          const length = 3 + Math.floor(9 * f);
          const a = path[k],
            b = path[k + length];
          const dx = sin(5.6 * j + n) * r * 0.56 * waterMotion;
          g.globalAlpha = waterMotion * (0.14 + (0.37 * (j % 3)) / 2) * sin(f * PI);
          g.strokeStyle = j % 4 ? '#fffefd' : '#aca59b';
          g.lineWidth = 0.54 + (r * 0.28 * (j % 3)) / 2;
          g.beginPath();
          g.moveTo(a[0] + dx, a[1]);
          g.lineTo(b[0] + dx * 0.78, b[1]);
          g.stroke();
        }
        if (!spare)
          for (let j = 0; j < 6; j++) {
            const f = fraction(t * 0.135 + 0.193 * j + n * 0.53);
            const radius = r * (2.2 + 6.3 * f);
            const px = cx + sin(j * 4.83 + n) * r * (1 + f * 6),
              py = cy + 4 + r * 1.12 * sin(j * 2) - f * f * 26;
            g.globalAlpha = sin(f * PI) * 0.28 * waterMotion;
            g.save();
            g.translate(px, py);
            g.scale(radius * 1.31, radius * 0.69);
            g.drawImage(vapour, -1, -1, 2, 2);
            g.restore();
          }
      }
    });
  }
  const vapour = document.createElement('canvas');
  vapour.width = vapour.height = 96;
  {
    const g = vapour.getContext('2d'),
      wash = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    wash.addColorStop(0, 'rgba(255,254,250,.99)');
    wash.addColorStop(0.48, 'rgba(255,253,249,.56)');
    wash.addColorStop(1, 'rgba(255,253,249,0)');
    g.fillStyle = wash;
    g.fillRect(0, 0, 96, 96);
  }
  riverFall(65, 680, 294, 246, [0, 1, 5]);
  riverFall(24, 845, 245, 292, [2, 3, 4]);

  // Wild geese. Each wing has a shoulder, wrist and swept tips, with short
  // flapping bouts alternating with glides. Ink density falls off into the mist.
  const flock = [
    [0, 0, 0.92],
    [19, 10, 0.78],
    [43, 6, 1],
    [57, 15, 0.95],
    [85, 21, 1.09],
    [114, 27, 0.94],
    [138, 38, 0.89],
    [157, 41, 0.85],
    [174, 33, 1],
  ];
  function goose(g, x, y, size, t, index) {
    const phase = index * 1.94,
      beat = t * 6.35 + phase;
    const flight = smooth(0.35 + 0.97 * sin(t * 0.91 + phase));
    const up = (0.36 + 0.5 * flight) * sin(beat) * (0.3 + 0.7 * flight) + 0.28;
    const hand = (0.45 + 0.55 * flight) * sin(beat - 0.75) + 0.2;
    g.save();
    g.translate(x, y + cos(beat) * 0.52 * flight);
    g.scale(size, size);
    function wing(side) {
      const armX = -1.25 + side * 2.35,
        armY = -up * 4.7 - side * 0.72;
      const tipX = armX - 4.6 + side * 1.48,
        tipY = armY - hand * 4.65 - side * 1.65;
      g.beginPath();
      g.moveTo(1.8, 0);
      g.quadraticCurveTo(armX + 2, armY - 0.8, armX, armY);
      g.quadraticCurveTo(armX - 1.9, armY - 0.19, tipX, tipY);
      g.lineTo(tipX + 1.7, tipY + 1.3);
      g.lineTo(tipX + 0.65, tipY + 0.72);
      g.quadraticCurveTo(armX - 1, armY + 1.93, -2, 0.59);
      g.lineTo(0.8, 1.16);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#786e61';
    wing(1);
    g.fillStyle = '#52483d';
    g.beginPath();
    g.moveTo(-6, 0.01);
    g.lineTo(-3, -0.16);
    g.quadraticCurveTo(-0.7, -1.56, 2, -0.78);
    g.lineTo(6, -1.12);
    g.quadraticCurveTo(7, -2.12, 8, -1.28);
    g.lineTo(9.7, -0.79);
    g.lineTo(6, -0.48);
    g.quadraticCurveTo(3, -0.42, 1, 1.23);
    g.quadraticCurveTo(-1, 1.9, -3, 0.74);
    g.lineTo(-6, 0.84);
    g.closePath();
    g.fill();
    g.fillStyle = '#564e43';
    wing(-1);
    g.restore();
  }
  localRegion(35, 62, 407, 177, (g, t) => {
    for (let j = 0; j < flock.length; j++) {
      const [dx, dy, s] = flock[j],
        v = fraction((t + 11.4) / 67);
      const x = dx + 86 + (v - 11.4 / 67) * 348;
      const y = dy + 78 - 62 * v + sin(t * 0.54 + j * 0.59) * 1.8 + sin(0.24 * t + j * 0.22) * 1.1;
      g.globalAlpha =
        smooth((x - 6) / 48) *
        (1 - smooth((x - 313) / 80)) *
        smooth(v / 0.11) *
        (1 - smooth((v - 0.855) / 0.142)) *
        (0.9 - 0.055 * (j % 3));
      if (g.globalAlpha > 0.002) goose(g, x, y, s, t, j);
    }
  });
  return still => {
    geese.style.visibility = still ? 'visible' : 'hidden';
    for (const b of fleet) {
      b.moving.style.visibility = still ? 'hidden' : 'visible';
      if (still) b.stillReflection.style.visibility = b.stillHull.style.visibility = 'visible';
    }
  };
}
