// A journey between the sun crow and the hare of the moon. The small
// seven-star figure is part of the lacquer, independent of the game path.
const dipper = [
  [63, 1652],
  [96, 1574],
  [151, 1531],
  [176, 1469],
  [145, 1400],
  [202, 1347],
  [252, 1425],
];
const scene = {
  number: 10,
  name: '星漢流光',
  theme: '合參',
  title: [42, 53, 0.84],
  poem: [570, 2756, 1.03],
  seal: [162, 175],
  arrival: [293, 364],
  arrivalFocus: 251,
  slipAt: 152,
  breeze: 0.36,
  brocade: `<path d="M-40 9L-23 1L-10 3L1 -7L4 10L30 15L37 -4L1 -7"/>
    <g fill="currentColor">${[
      [-40, 9],
      [-23, 1],
      [-10, 3],
      [1, -7],
      [4, 10],
      [30, 15],
      [37, -4],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.3"/>`)
      .join('')}</g>`,
  // The bowl closes at the place where the handle joins it.
  landing: `<g id="dipper">
    <polyline points="${dipper.concat([dipper[3]]).join(' ')}" fill="none" stroke="#b88442" stroke-width="1.15"/>
    ${dipper.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 5.4 : 4.1}" stroke="#80502a" fill="url(#brass)"/>`).join('')}
  </g>`,
  finish: `<g id="moon-rim" fill="none" stroke="url(#brass)">
     <circle cx="470" cy="290" r="201" stroke-width="2.5"/>
     <circle cx="470" cy="290" r="205" stroke-width=".9"/>
     ${Array.from({ length: 28 }, (_, i) => `<path d="M470 85v-${i % 7 === 0 ? 11 : 5}" transform="rotate(${(i * 360) / 28} 470 290)" stroke-width="${i % 7 === 0 ? 2.7 : 1.3}"/>`).join('')}
  </g>`,
  stops: [
    [481, 2733, 115],
    [565, 2539, 106],
    [335, 2360, 112],
    [136, 2259, 113],
    [172, 2064, -105],
    [363, 1869, -111],
    [337, 1674, -122, 49],
    [551, 1498, -114],
    [566, 1303, 104],
    [415, 1166, 108],
    [540, 995, 102],
    [479, 819, 113],
    [323, 694, 111],
    [125, 597, 110, 65],
    [192, 425, -106, 58],
  ],
  // These are incised straight chords. Lift the graver at the crossing
  // curl of cinnabar vapour between the fourth and fifth studs.
  path: ['L', 'L', 'L', 'L161 2123 M163 2112 L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L', 'L'],
  thread: d => `<path d="${d}" stroke="#633416" stroke-width="3.2"/>
    <path d="${d}" stroke="#ffdb85" stroke-width="1.7"/>`,
  foot: ([x, y]) => `<g transform="translate(${x} ${y})">
    <circle r="13" fill="#1c120d" stroke="#db9a50" stroke-width="1.7"/>
    <circle r="9.2" fill="url(#brass)"/>
    <circle r="6" fill="#7e3217"/>
    <circle r="3.7" fill="#fff3cd"/>
  </g>`,
};

// Let each star brighten where it was set into the lacquer. No light
// runs along the line between standards. The dim stars are in the print.
const sky = [
  [38, 305],
  [111, 378],
  [133, 389],
  [102, 399],
  [30, 498],
  [216, 532],
  [257, 538],
  [401, 602],
  [480, 627],
  [448, 645],
  [668, 750],
  [656, 759],
  [683, 777],
  [444, 864],
  [587, 1039],
  [602, 1047],
  [664, 1060],
  [617, 1089],
  [191, 1268],
  [665, 1283],
  [464, 1285],
  [210, 1286],
  [673, 1357],
  [82, 1400],
  [66, 1433],
  [330, 1433],
  [83, 1440],
  [56, 1446],
  [357, 1452],
  [217, 1554],
  [265, 1593],
  [254, 1605],
  [168, 1765],
  [66, 1892],
  [78, 1903],
  [331, 1917],
  [641, 1970],
  [676, 1998],
  [582, 2063],
  [187, 2200],
  [567, 2226],
  [34, 2367],
  [140, 2450],
  [404, 2542],
  [677, 2635],
  ...dipper,
];
function starlight() {
  // Each cluster has a generous quiet interval. The brightest core is
  // never more than a few pixels across, even on the largest scroll.
  const bands = 8;
  for (let i = 0; i < bands; i++) {
    const pts = sky.filter(([, y]) => Math.floor(y / 370) === i);
    if (!pts.length) continue;
    const xs = pts.map(([x]) => x),
      ys = pts.map(([, y]) => y);
    const x = Math.max(0, Math.min(...xs) - 26),
      y = Math.min(...ys) - 26;
    const w = Math.min(width, Math.max(...xs) + 26) - x,
      h = Math.max(...ys) + 26 - y;
    const patch = region(x, y, w, h, (g, t) => {
      for (const [u, v] of pts) {
        const seed = noise(u - v * 3);
        const p = t * (1.23 + seed * 1.88) + v;
        const glow = (0.5 + 0.5 * sin(p)) ** 3 * (0.5 + 0.5 * (0.5 + 0.5 * cos(0.47 * p + u)));
        const core = dipper.some(([x, y]) => u === x && v === y) ? 5 : 2.8;
        pool(g, u, v, 4 * core, 4 * core, '#ffc372', 0.14 + 0.79 * glow);
        pool(g, u, v, core, core, '#ffffe2', 0.31 + 0.68 * glow);
      }
    });
    patch.kind = 'stars';
    patch.density = spare ? 0.65 : 1;
  }
}

// The hare and the tiger stay still. A change of viewing angle catches
// different pieces of shell. The three panels share a single small atlas.
async function installLandscape() {
  starlight();
  const shell = new Image();
  shell.src = '10-shell.webp';
  await shell.decode();
  let row = 0;
  for (const [x, y, w, h] of [
    [260, 84, 416, 412],
    [0, 694, 368, 496],
    [14, 2504, 412, 406],
  ]) {
    const start = row;
    row += h / 2;
    const patch = localRegion(x, y, w, h, (g, t) => {
      const phase = y * 0.007;
      const a = 0.43 * sin(t * 0.86 + phase) + 0.21 * sin(t * 1.34 + phase * 0.7);
      const light = g.createLinearGradient(w * (0.1 + a), 0, w * (0.74 - a), h);
      for (let j = 0; j <= 18; j++) {
        const d = j / 18;
        const ripple = 0.5 + 0.5 * cos(14 * d + phase + 0.81 * sin(t * 1.08));
        const flash = 0.5 + 0.5 * cos(39 * d + 2.6 * a + phase);
        light.addColorStop(
          d,
          'rgba(255,255,255,' + (0.05 + 0.45 * ripple * ripple + 0.24 * flash * ripple) + ')',
        );
      }
      g.drawImage(shell, 0, start, w / 2, h / 2, 0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = light;
      g.fillRect(0, 0, w, h);
    });
    patch.canvas.style.mixBlendMode = 'screen';
    patch.density = spare ? 0.65 : 1;
    patch.kind = 'shell';
  }
}
