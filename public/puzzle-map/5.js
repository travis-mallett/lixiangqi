// Two changes of scale. Existing camel prints and the passing caravan
// carry the eye to the unmarked sand above. Preserve both as painted.
const scene = {
  number: 5,
  name: '大漠駝鈴',
  theme: '重炮',
  title: [472, 28, 0.83],
  poem: [573, 2805, 1.04],
  arrival: [216, 354],
  seal: [577, 293],
  breeze: 0.48,
  stops: [
    [310, 2953, 104],
    [422, 2752, 100],
    [158, 2553, -95],
    [371, 2403, 96],
    [99, 2256, 102],
    [299, 2046, 96],
    [581, 1835, -104],
    [205, 1556, 102],
    [348, 1309, -100],
    [639, 1156, -102],
    [179, 1033, 101],
    [346, 845, -99],
    [80, 646, 100],
    [479, 544, 99, 58],
    [325, 433, 102],
  ],
  path: [
    'C131 2865 431 2833',
    'C441 2630 149 2630',
    'C162 2477 409 2459',
    'C333 2348 62 2336',
    'C112 2184 286 2183',
    'Q302 1956 461 1891 Q542 1854',
    'L',
    'L191 1550 M52 1442 Q69 1387',
    'C578 1266 743 1247',
    'C551 1116 313 1072',
    'C-79 934 261 904',
    'C502 755 -116 767',
    'Q133 603 320 577 Q438 554',
    'C643 508 546 460',
    'C95 414 341 392',
  ],
};

// A breeze lifts a veil from the lee of an existing dune. Long, quiet
// intervals separate the gusts. No drifting stroke follows the trail.
function sand(x, y, w, h, tilt) {
  region(x, y, w, h, (g, t) => {
    const pulse = 0.53 + 0.38 * sin(0.64 * t + x * 0.01) + 0.08 * cos(1.52 * t);
    g.lineCap = 'round';
    for (let i = 0; i < (spare ? 36 : 83); i++) {
      const a = noise(i + x * 0.55),
        b = noise(i + 39);
      const u = part(t * (0.17 + 0.11 * a) + noise(i + 185));
      const px = x + w * (0.82 - 0.67 * u + 0.15 * (b - 0.5));
      const py = y + h * (0.49 + tilt * (0.47 - u) + (0.28 * a - 0.09) - 0.125 * sin(4.6 * u + b * 2));
      const alpha = envelope(u) * pulse;
      if (i < 6) pool(g, px, py, w * 0.18, h * 0.182, '#fff1c7', alpha * 0.29);
      g.globalAlpha = alpha * (0.36 + 0.56 * b);
      line(
        g,
        i % 5 ? '#fff0bc' : '#ae621e',
        0.56 + a * 1.2,
        px,
        py,
        1 + (i % 4 ? 2 : 16) * b,
        -0.5 + b * 0.9,
      );
      g.globalAlpha = 1;
    }
  });
}
function installLandscape() {
  plume(637, 484, 71, 84, true);
  plume(78, 1041, 41, 104, true);
  sand(35, 426, 293, 82, -0.18);
  sand(306, 589, 417, 98, -0.2);
  sand(70, 763, 246, 86, -0.27);
  sand(309, 845, 394, 105, -0.22);
  sand(116, 1066, 350, 98, 0.22);
  sand(277, 1286, 446, 151, -0.51);
  sand(14, 1403, 299, 102, -0.41);
  sand(237, 1663, 337, 127, -0.22);
  sand(400, 1874, 324, 122, -0.43);
  sand(316, 2106, 408, 102, -0.23);
  sand(1, 2188, 355, 103, -0.26);
  sand(256, 2502, 242, 84, 0.36);
  sand(239, 2774, 485, 149, -0.52);
  sand(0, 2894, 278, 94, 0.24);
  petals(0, 1426, 186, 226, 14, true);
  petals(6, 1552, 268, 238, 11, true);
  petals(6, 2713, 181, 173, 11, true);
  petals(548, 2329, 170, 177, 7, true);
  willow(406, 2447, 56, -1);
  willow(616, 2497, 61, -1);
  region(539, 818, 110, 36, (g, t) => {
    wavelets(g, t, 546, 826, 98, 13, 0.9);
    ripple(g, t, 592, 838, 19, 3, 0.64, 0.24);
  });
  region(480, 2533, 189, 75, (g, t) => {
    wavelets(g, t, 512, 2547, 89, 10, 0.94);
    wavelets(g, t, 574, 2562, 81, 28, 0.93);
    ripple(g, t, 572, 2558, 32, 4, 0.64, 0.23);
  });
}
