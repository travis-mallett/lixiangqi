// The old embankment carries the route. Interrupt it for the porters,
// ox and the branches at the last bend below the hill pavilion.
const scene = {
  number: 6,
  name: '江南春行',
  theme: '白臉將',
  title: [31, 22, 0.75],
  poem: [49, 2835, 0.93],
  arrival: [569, 302],
  seal: [30, 251],
  breeze: 0.28,
  stops: [
    [329, 2793, -98],
    [267, 2541, -114, 113],
    [517, 2377, -99],
    [162, 2193, -102],
    [418, 1989, -102],
    [216, 1771, 106],
    [297, 1541, -98],
    [420, 1420, -102],
    [73, 1310, 110],
    [287, 1129, -97],
    [445, 934, -100],
    [219, 838, -98],
    [486, 753, 103],
    [470, 574, 106],
    [345, 407, -103],
  ],
  path: [
    'C322 2729 406 2709 438 2654 M412 2600 Q386 2590 350 2577 Q281 2553',
    'Q252 2492 314 2461 M349 2444 C403 2415 491 2413',
    'C528 2292 149 2290',
    'Q186 2146 303 2083 M408 2013 Q417 2003',
    'C476 1861 295 1832',
    'Q162 1721 168 1696 M174 1632 Q213 1574',
    'Q508 1463',
    'C344 1368 140 1358',
    'C-22 1237 171 1185',
    'C317 1085 351 1060 413 1040 Q509 1006 471 971 M437 941 Q433 936',
    'C383 907 286 901 247 875 M225 852 Q220 847',
    'C221 803 391 785',
    'C542 705 471 699 414 683 M389 677 Q310 661 301 646 M322 625 Q402 604',
    'C576 518 373 513 480 484 C641 441 394 434',
    'Q374 410 404 397 M455 367 L489 345 M520 321 Q537 312',
  ],
};

// The ferry uses a transparent hull on the open water painted below it.
// Reflect the moving waterline strip by strip, breaking ink further down.
function ferryWater(g, t) {
  wavelets(g, t, 109, 2866, 380, 102, 0.86);
  wavelets(g, t, 394, 2902, 247, 96, 0.86);
  if (!boat.naturalWidth) return;
  const x = 311 + 2.3 * sin(t * 0.86) + 0.84 * sin(t * 1.29);
  const y = 2921 + 2.1 * sin(1.92 * t) + 0.54 * sin(3.75 * t + 0.8);
  const pitch = 0.012 * sin(1.68 * t + 1.1) + 0.005 * sin(2.15 * t);
  const w = 245,
    h = w / 3;
  const bottom = 164;
  g.save();
  g.translate(x, y);
  g.rotate(pitch);
  for (let i = 0; i < (spare ? 16 : 28); i++) {
    const step = spare ? 3.5 : 2;
    const z = i * step;
    const f = z / 56;
    const ripple = sin(z * 0.39 + t * 3.62) + 0.53 * sin(z * 1.28 - 2.72 * t);
    const dx = (2.8 + f * 7.4) * ripple;
    const sy = bottom - 2.6 * z + 1.4 * ripple;
    g.globalAlpha = Math.max(0, (0.45 + 0.155 * sin(5.74 * i + 2.8 * t)) * (1 - f));
    g.drawImage(boat, 0, sy - 6, 600, 6.5, -w / 2 + dx, z, w + f * 2, step * (0.87 + 0.13 * sin(5 * i + t)));
  }
  g.restore();
  ripple(g, t, 315, 2924, 155, 19, 0.74, 0.25);
  ripple(g, t, 209, 2916, 55, 9, 0.87, 0.35);
  ripple(g, t, 392, 2914, 68, 10, 0.74, 0.38);
  line(g, '#a99878', 1.7, 218, y + 1, 181, -1);
  g.save();
  g.translate(x, y);
  g.rotate(pitch);
  g.drawImage(boat, -w / 2, (-h * bottom) / 200, w, h);
  g.restore();
  g.save();
  g.lineWidth = 1.22;
  g.strokeStyle = '#70523d';
  g.beginPath();
  g.moveTo(256, 2827);
  g.quadraticCurveTo(232, 2870, x - 97, y - 22 - 97 * pitch);
  g.stroke();
  g.restore();
}
function installLandscape() {
  swifts(146, 55, 568, 165, 5, 29, 0.84);
  plume(64, 453, 27, 74);
  plume(254, 496, 17, 68);
  plume(626, 1296, 41, 76);
  plume(103, 2410, 47, 94);
  petals(428, 274, 275, 128, 9);
  petals(74, 448, 301, 151, 10);
  petals(44, 591, 183, 146, 11);
  petals(427, 884, 207, 139, 7);
  petals(486, 1235, 234, 221, 10);
  petals(3, 1583, 201, 212, 13);
  petals(390, 1749, 326, 276, 18);
  petals(163, 2123, 292, 145, 13);
  petals(10, 2254, 229, 170, 9);
  petals(376, 2521, 348, 213, 14);
  petals(236, 2675, 344, 198, 11);
  willow(96, 933, 148, 1);
  willow(552, 978, 175, 1);
  willow(676, 967, 108, -1);
  willow(291, 2356, 88, 1);
  willow(384, 2460, 97, -1);
  willow(253, 2657, 115, -1);
  willow(188, 2681, 109, 1);
  region(3, 1099, 251, 75, (g, t) => {
    wavelets(g, t, 20, 1128, 149, 27, 0.92);
    wavelets(g, t, 73, 1124, 123, 18, 1.12);
    ripple(g, t, 117, 1127, 99, 12, 0.88, 0.33);
  });
  region(360, 1113, 364, 104, (g, t) => {
    wavelets(g, t, 383, 1128, 176, 39, 1);
    wavelets(g, t, 491, 1154, 229, 34, 1);
    ripple(g, t, 437, 1149, 61, 9, 0.66, 0.28);
    ripple(g, t, 555, 1170, 36, 7, 0.73, 0.38);
  });
  region(0, 2582, 315, 139, (g, t) => {
    wavelets(g, t, 142, 2620, 117, 21, 1.2);
    wavelets(g, t, 19, 2670, 114, 41, 1.1);
    stream(
      g,
      t,
      [
        [272, 2605],
        [237, 2612],
        [152, 2638],
        [100, 2673],
      ],
      10,
      39,
      '#898260',
    );
    ripple(g, t, 102, 2665, 40, 8, 0.78, 0.26);
  });
  region(89, 2815, 606, 215, ferryWater);
}
