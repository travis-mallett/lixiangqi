// Upper Qinhuai street, from the carp lamp to the city gate.
const scene = {
  number: 7,
  name: '上元燈市',
  theme: '重炮',
  title: [45, 25, 0.85],
  poem: [17, 2823, 0.97],
  shadePoem: true,
  seal: [50, 278],
  arrival: [535, 504],
  // Open the light down the street, preserving the figures in the arch.
  finish: `<ellipse cx="535" cy="490" rx="76" ry="66" fill="url(#candle)" opacity=".56"/>
    <path d="M520 510L548 510L561 522L465 553L460 549Z" fill="url(#candle)" opacity=".41"/>
    <path d="M511 510V483A24 24 0 0 1 559 483V510" stroke="#ffdb7b" stroke-width="2" fill="none" opacity=".64"/>`,
  breeze: 0.25,
  stops: [
    [364, 2951, -104],
    [469, 2732, -111],
    [252, 2536, -105],
    [313, 2326, -105],
    [394, 2134, 102],
    [308, 1965, 105],
    [413, 1810, 110],
    [211, 1644, 110],
    [228, 1443, 116],
    [422, 1302, -100],
    [317, 1130, 106],
    [194, 983, -107],
    [385, 849, -107],
    [153, 685, 100],
    [370, 575, -106],
  ],
  path: [
    'C356 2863 491 2820',
    'C463 2648 278 2636',
    'C211 2455 298 2413',
    'C341 2260 360 2183',
    'C420 2067 313 2053',
    'C311 1906 425 1896',
    'C392 1714 273 1709',
    'C164 1544 159 1505',
    'Q281 1364',
    'C567 1220 433 1181',
    'C192 1072 141 1044',
    'C269 931 413 939',
    'C366 794 122 761',
    'C169 632 267 616',
    'Q399 565 479 545 Q531 532',
  ],
  // Short lengths of copper laid in the paving with small gilt joints.
  thread: d => `<path d="${d}" stroke="#6c311b" stroke-width="3.1"/>
    <path d="${d}" stroke="#ffc46a" stroke-width="1.7" stroke-dasharray="21 6"/>
    <path d="${d}" stroke="#ffed99" stroke-width="4.3" stroke-dasharray=".1 26.9" stroke-dashoffset="3"/>`,
};

// Silk bunches hang from the existing brass knots. The same measured
// shape is used in the still image and in the wind.
const tassels = [
  [389.4, 2400.4, 1],
  [437.9, 2427.7, 1.08],
  [492.7, 2461.4, 1.12],
  [536.4, 2424.1, 0.91],
  [645.1, 2332.7, 1.02],
  [667, 2359.5, 0.65],
  [691.3, 2359.5, 0.62],
];
const bunches = [
  ['#7f2416', 'M-2.8 0L-4.3 36Q0 38.4 4.3 36L2.5 0Z'],
  ['#d7481f', 'M-2.3 2L-3.3 35L-1.7 37L-.6 2L.1 35H2.5L1.7 2Z'],
  ['#f68938', 'M-1 1L-2 35L-.8 27L.1 1ZM1.3 2L2.2 34L2.4 30Z'],
  ['#ffbb53', 'M-2.7 .3H2.8V2H-2.7Z'],
];
scene.landing = `<g id="fringe">${tassels
  .map(
    ([x, y, s]) =>
      `<g transform="translate(${x} ${y}) scale(${s})">${bunches.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('')}</g>`,
  )
  .join('')}</g>`;

// Pockets of warm air rising inside the paper. The tint rises and falls
// with the wick. The wooden frame and lamp silhouette do not change.
function lamps(x, y, w, h, lights) {
  region(x, y, w, h, (g, t) => {
    for (const [a, b, r, aspect = 1] of lights) {
      const seed = a * 0.173 + b * 0.232;
      const pulse =
        0.53 +
        0.22 * sin(t * 2.3 + seed) +
        0.16 * sin(t * 4.73 + seed * 0.8) +
        0.09 * sin(t * 7.64 + seed * 0.2);
      pool(g, a, b, r * 1.6, r * aspect * 1.35, '#ff7719', 0.28 * pulse);
      pool(
        g,
        a + 0.7 * sin(t * 4 + seed),
        b - 1.7 * pulse,
        r * 0.69,
        r * aspect * 0.86,
        '#ffef92',
        0.78 * pulse,
      );
    }
  }).kind = 'lantern';
}

// Inside one of the faceted lamps the draught turns a cut-paper horse.
// Foreshortening at the two edges suggests the revolving inner cylinder.
function turnLamp() {
  const horse = new Path2D(
    'M-10 -6L-7 -8L-6 -11L-5 -8Q-2 -7 -1 -2L6 -3Q10 -6 12 -1L10 -2Q10 3 13 3Q10 4 8 0L6 2L10 6L7 6L3 3L2 7H0L2 2L-3 2L-8 6L-10 6L-5 1L-9 1L-12 4L-12 2L-9 -1L-6 -1L-6 -5L-10 -4Z',
  );
  region(273, 1776, 31, 37, (g, t) => {
    g.beginPath();
    g.rect(276, 1784, 23.4, 18.9);
    g.clip();
    for (let i = 0; i < 3; i++) {
      const angle = (TAU * i) / 3 - t * 0.76 - 0.09 * sin(t * 0.83),
        front = cos(angle);
      if (front <= 0) continue;
      g.save();
      g.translate(288 + 15 * sin(angle), 1795);
      g.scale(0.8 * (0.35 + 0.65 * front), 0.86);
      g.fillStyle = '#972f17';
      g.globalAlpha = 0.68 * smooth(front * 2.3);
      g.fill(horse);
      g.restore();
    }
  }).kind = 'shadow';
}

// The reflections in the original ink painting move in short transverse
// strips. Clip to the openings of the arches and the edge of each quay.
function canal(x, y, w, h, boundary, lights) {
  const water = new Path2D(boundary);
  const painting = document.getElementById('painting');
  region(x, y, w, h, (g, t) => {
    g.clip(water);
    const step = spare ? 3 : 2;
    for (let j = 0; j < h; j += step) {
      const b = y + j;
      const a = sin(0.32 * b + 2.65 * t) + 0.51 * sin(0.71 * b - 3.48 * t) + 0.28 * sin(1.72 * b - 1.2 * t);
      const dx = 3.3 * a,
        dy = 0.84 * sin(b * 0.35 - t * 2.31) + 0.47 * a;
      g.drawImage(painting, x + dx, b + dy, w, step + 0.45, x, b, w, step + 0.53);
    }
    g.lineCap = 'round';
    for (const [cx, cy, run] of lights) {
      for (let j = 0; j < 15; j++) {
        const seed = noise(cx + 5 * j);
        const u = part(j * 0.213 + t * (0.146 + 0.088 * seed));
        const len = 3 + 10 * seed,
          sx = cx - len / 2 + sin(1.8 * t + j) * 6;
        g.globalAlpha = 0.72 * envelope(u) * (0.68 + 0.32 * sin(j + t * 5));
        line(g, j % 3 ? '#ffbd63' : '#ffedac', 0.58 + seed, sx, cy + u * run, len, 0.75 - seed);
      }
    }
  }).kind = 'river';
}
function installLandscape() {
  lamps(409, 319, 253, 237, [
    [454, 352, 17],
    [505, 353, 14],
    [584, 354, 18],
    [615, 354, 15],
    [468, 404, 21],
    [553, 405, 23],
    [611, 405, 16],
    [519, 481, 17],
    [545, 481, 17],
    [536, 507, 51, 0.55],
  ]);
  lamps(38, 502, 407, 262, [
    [92, 631, 18],
    [129, 621, 16],
    [201, 571, 12],
    [254, 554, 16],
    [310, 539, 11],
    [370, 541, 13],
    [425, 522, 13],
    [205, 659, 16],
    [254, 683, 13],
    [295, 686, 16],
    [331, 718, 15],
    [370, 753, 14],
  ]);
  lamps(44, 780, 467, 298, [
    [470, 843, 21],
    [448, 882, 14],
    [304, 832, 15],
    [270, 863, 17],
    [200, 891, 15],
    [107, 934, 17],
    [102, 1003, 16],
    [275, 990, 16],
    [331, 1027, 14],
  ]);
  lamps(54, 1035, 638, 242, [
    [443, 1073, 19],
    [478, 1104, 12],
    [586, 1149, 18],
    [631, 1181, 17],
    [305, 1194, 17],
    [237, 1235, 19],
    [151, 1238, 17],
  ]);
  lamps(114, 1150, 471, 445, [
    [150, 1376, 15],
    [213, 1328, 16],
    [283, 1284, 12],
    [333, 1205, 14],
    [542, 1263, 14],
    [470, 1309, 17],
    [404, 1350, 15],
    [342, 1405, 14],
    [273, 1534, 18],
  ]);
  lamps(282, 1595, 376, 186, [
    [313, 1615, 13],
    [399, 1645, 14],
    [445, 1668, 15],
    [512, 1666, 18],
    [589, 1693, 20],
    [557, 1751, 23],
  ]);
  lamps(188, 1731, 459, 216, [
    [288, 1793, 23],
    [241, 1807, 19],
    [592, 1801, 24],
    [528, 1902, 18],
    [569, 1930, 23],
  ]);
  turnLamp();
  lamps(10, 1980, 714, 140, [
    [70, 2067, 18],
    [115, 2049, 25],
    [149, 2039, 17],
    [598, 2022, 20],
    [645, 2032, 19],
    [690, 2045, 26],
  ]);
  lamps(8, 2288, 202, 157, [
    [115, 2346, 24],
    [81, 2380, 14],
    [33, 2412, 14],
  ]);
  lamps(352, 2178, 372, 415, [
    [420, 2342, 40],
    [489, 2338, 78, 0.71],
    [565, 2369, 37, 0.61],
    [640, 2412, 31, 0.61],
    [645, 2281, 42],
    [667, 2331, 16, 1.36],
    [691, 2331, 15, 1.36],
    [685, 2532, 21],
    [535, 2516, 16],
    [573, 2561, 31, 0.77],
  ]);
  const fringes = bunches.map(([fill, d]) => [fill, new Path2D(d)]);
  region(360, 2323, 359, 186, (g, t) => {
    for (const [x, y, k] of tassels) {
      const phase = t * 2.61 - x * 0.013;
      g.save();
      g.translate(x, y - 0.8);
      g.rotate(0.063 + 0.182 * sin(phase) + 0.067 * sin(phase * 1.38 - y * 0.046));
      g.scale(k, k);
      g.transform(1, 0, 0.021 * cos(t * 3.3 + y), 1, 0, 0);
      for (const [fill, shape] of fringes) {
        g.fillStyle = fill;
        g.fill(shape);
      }
      g.restore();
    }
  }).kind = 'fringe';
  canal(
    0,
    1246,
    342,
    204,
    'M0 1378L102 1349L135 1323L177 1316L255 1280L268 1284L225 1311L199 1311V1331L165 1352L135 1356V1382L85 1420L23 1402L0 1401Z',
    [
      [66, 1368, 58],
      [85, 1361, 44],
      [160, 1317, 53],
    ],
  );
  canal(
    306,
    1301,
    418,
    285,
    'M345 1497L420 1499L431 1433L503 1436L520 1397L585 1386L650 1378L692 1316H725V1532L526 1524L469 1574L386 1562L343 1517Z',
    [
      [406, 1498, 77],
      [496, 1442, 105],
      [566, 1390, 100],
      [626, 1390, 130],
      [697, 1330, 128],
    ],
  );
  canal(0, 2749, 248, 292, 'M0 2784L83 2792L132 2838L217 2879L241 2936L160 3042H0Z', [
    [150, 2859, 97],
    [179, 2891, 110],
  ]);
  return still => {
    document.getElementById('fringe').style.visibility = still ? 'visible' : 'hidden';
  };
}
