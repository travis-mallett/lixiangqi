// The snow is broken only where the traveller can walk. Resume the
// tracks behind each watchtower rather than drawing over the tiled roof.
const scene = {
  number: 9,
  name: '長城飛雪',
  theme: '重炮',
  title: [565, 43, 0.93],
  poem: [594, 2753, 1.02],
  seal: [577, 327],
  arrival: [151, 164],
  arrivalFocus: 142,
  landing: `<g stroke="#443831" stroke-linejoin="round">
    <path d="M144 165L158 164L182 160L171 164Z" fill="#706979" opacity=".47" stroke="none"/>
    <path d="M144 166V162L147 159H155L158 162V166Z" fill="#686267" stroke-width=".8"/>
    <path d="M145 162H157" stroke="#cebf9b"/>
    <path d="M149 161L149.8 50H152.2L153 161Z" fill="#643831" stroke-width=".85"/>
    <path d="M150 156L150.6 54" stroke="#d39052" stroke-width=".9"/>
    <path d="M151 40L154 50L152 55H150L148 50Z" fill="url(#brass)" stroke-width=".8"/>
    <path d="M148 54H154V57H148ZM148 60H154V63H148ZM148 92H154V95H148ZM148 148H154V151H148Z" fill="url(#brass)" stroke-width=".75"/>
  </g>`,
  breeze: 0.64,
  stops: [
    [329, 2956, -103],
    [179, 2716, 112],
    [162, 2461, 106],
    [544, 2321, 100],
    [325, 2130, 115],
    [193, 1923, -105],
    [421, 1690, 113],
    [503, 1541, 111],
    [281, 1439, 110],
    [273, 1149, 112],
    [542, 1068, 103],
    [383, 879, 109],
    [181, 721, 113],
    [508, 636, -112],
    [389, 359, 109],
  ],
  path: [
    'C296 2826 219 2779',
    'C91 2633 36 2534',
    'C249 2388 405 2384',
    'C655 2266 384 2210',
    'C258 2068 203 1979',
    'C201 1813 323 1775',
    'C479 1632 522 1595',
    'C484 1491 367 1474',
    'Q140 1401 145 1354 M179 1214 Q192 1183',
    'C360 1114 463 1099',
    'C682 1017 626 997 552 952 M478 922 Q447 903',
    'C331 837 257 851 254 824 C251 802 293 795 282 768 C274 745 224 741',
    'C222 721 398 663',
    'L604 609 Q622 604 609 590 L541 520',
    'L236 184 Q228 168',
  ],
  // The toes alternate to either side of a very shallow trough in the snow.
  thread: d => `<path d="${d}" stroke="#b1a7a5" stroke-width="5" opacity=".27"/>`,
  decorate(leg) {
    const path = leg.firstElementChild,
      length = path.getTotalLength();
    let steps = '',
      side = 1;
    for (let at = 8; at < length - 5;) {
      const p = path.getPointAtLength(at);
      const q = path.getPointAtLength(at + 1);
      const angle = Math.atan2(q.y - p.y, q.x - p.x);
      const k = 0.68 + (0.4 * p.y) / 3041,
        offset = side * 3.5 * k;
      const x = p.x - Math.sin(angle) * offset,
        y = p.y + Math.cos(angle) * offset;
      steps += `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${((angle * 180) / Math.PI + side * 7).toFixed(2)}) scale(${k.toFixed(2)})">
        <path d="M-4 1Q-4 -2 -2 -2H3Q6 -2 5 1Q3 3 0 2L-3 2Z" fill="#655665"/>
        <path d="M-4 1Q-3 3 4 2" fill="none" stroke="#fff" stroke-width="1.4"/></g>`;
      side *= -1;
      at += 13.4 * k;
    }
    leg.insertAdjacentHTML('beforeend', steps);
  },
};

// Wind is toward the left, like the plumes on the two soldiers.
// Integrate the gusts so even a dropped frame leaves the air and silk in
// phase. Don't multiply elapsed time by a variable velocity.
const pressure = t => 1 + 0.31 * Math.sin(1.17 * t) + 0.17 * Math.cos(2.42 * t);
const travel = t => t - (0.31 / 1.17) * Math.cos(1.17 * t) + (0.17 / 2.42) * Math.sin(2.42 * t);
scene.pressure = pressure;

// 風翻一幟紅. This long signal opens only at the end. The mast, the
// stitching along the hoist and the stone socket never leave the terrace.
function signal(t) {
  const wind = pressure(t);
  const phase = travel(t) * 6.7;
  const length = 112 + 6 * wind;
  function point(u, v) {
    const wave = Math.sin(9 * u - phase) + 0.34 * Math.sin(15 * u - phase * 1.3);
    const y = 62 + u * (16 - 10 * wind) + 12.5 * u * wave;
    const depth = 31 * (1 - 0.68 * u) * (1 + 0.09 * u * Math.sin(9 * u - phase));
    return [149 - length * u, y + v * depth];
  }
  function edge(v, until = 1) {
    const points = [];
    for (let j = 0; j <= 24; j++) points.push(point((until * j) / 24, v));
    return points;
  }
  const strip = (a, b, c = 1, d = c) => edge(a, c).concat(edge(b, d).reverse());
  // Small hooked cloud near the hoist. Project every stitch with its silk.
  const cloud = [
    [6, 13],
    [9, 9],
    [13, 9],
    [16, 6],
    [21, 6],
    [24, 9],
    [29, 9],
    [31, 12],
    [34, 12],
    [39, 10],
    [49, 11],
    [40, 12],
    [33, 16],
    [28, 14],
    [24, 13],
    [21, 15],
    [23, 18],
    [28, 17],
    [25, 20],
    [21, 20],
    [18, 17],
    [18, 13],
    [21, 11],
    [26, 12],
    [22, 10],
    [20, 8],
    [17, 8],
    [15, 12],
    [11, 11],
    [9, 13],
    [10, 15],
    [15, 15],
    [17, 19],
    [15, 22],
    [11, 21],
    [14, 19],
    [13, 17],
    [9, 18],
  ];
  return [
    ['#842019', [...edge(0), point(0.79, 0.52), ...edge(1, 0.95).reverse()]],
    ['#bb2816', [...edge(0.025, 0.98), point(0.77, 0.52), ...edge(0.86, 0.9).reverse()]],
    ['#d6391d', strip(0.17, 0.48, 0.82, 0.5)],
    ['#efb65a', strip(0.06, 0.098, 0.91, 0.89)],
    ['#dda055', strip(0.89, 0.925, 0.84, 0.86)],
    ['#ffce75', cloud.map(([x, y]) => point(x / 118, y / 29))],
  ];
}
scene.finish = `<g id="signal">${signal(0)
  .map(([fill, points]) => `<path fill="${fill}" d="M${points.join('L')}Z"/>`)
  .join('')}</g>`;

// A gust scours the lip of a crenel. The white mass accelerates and
// thins into a few flecks. It does not drag any of the masonry with it.
function powder(x, y, reach, rise) {
  const w = reach * 1.39,
    h = rise * 2.4;
  region(x - w + 18, y - h + 17, w, h, (g, t) => {
    const wind = pressure(t),
      strength = smooth((wind - 0.62) * 1.5);
    const count = spare ? 14 : 28;
    for (let j = 0; j < count; j++) {
      const seed = noise(x + j * 0.71),
        f = part(travel(t) * (0.51 + seed * 0.47) + noise(11 + j));
      const opacity = (0.42 + 0.58 * strength) * envelope(f);
      const dx = x - f * reach * (0.44 + seed * 0.6);
      const dy = y - rise * f * (1.3 - 0.77 * f + 0.46 * seed) + rise * f * 0.38 * sin(t * 3.2 + 7 * seed);
      if (j < 5) pool(g, dx, dy, 7 + reach * 0.17 * f, 2 + rise * 0.32 * f, '#fcfaff', opacity * 0.53);
      g.globalAlpha = opacity * 0.97;
      line(g, '#fffdfb', 1.45 - seed * 0.5, dx, dy, 2 + f * wind * 5, 1 - seed * 0.83);
      g.globalAlpha = 1;
    }
  }).kind = 'powder';
}
function installLandscape() {
  const silk = document.getElementById('signal');
  const pennon = region(7, 30, 144, 104, (g, t) => {
    if (progress !== 15) return;
    for (const [fill, points] of signal(t)) {
      g.fillStyle = fill;
      g.beginPath();
      for (const [x, y] of points) g.lineTo(x, y);
      g.fill();
    }
  });
  pennon.kind = 'signal';
  pennon.density = 2;
  powder(171, 182, 88, 26);
  powder(312, 318, 105, 34);
  powder(480, 496, 125, 39);
  powder(519, 648, 120, 31);
  powder(316, 774, 96, 32);
  powder(615, 991, 102, 23);
  powder(333, 1104, 127, 29);
  powder(173, 1235, 98, 37);
  powder(437, 1506, 139, 43);
  powder(349, 1688, 135, 49);
  powder(314, 1892, 145, 36);
  powder(385, 2091, 122, 39);
  powder(566, 2195, 128, 32);
  powder(376, 2421, 162, 34);
  powder(224, 2622, 123, 43);
  powder(321, 2701, 131, 45);
  powder(447, 2908, 157, 42);
  // One field in scroll coordinates, independently clipped and suspended
  // in eight windows. No strip resets or stationary lines between bands.
  const n = 8,
    h = height / n;
  const flakes = Array.from({ length: spare ? 388 : 703 }, (_, i) => {
    const near = noise(i + 38.1) ** 1.42;
    return {
      x: noise(i + 0.91),
      y: noise(i + 13.66),
      angle: i * 0.817,
      speed: 63 + near * 153,
      fall: 29 + near * 63 + noise(i * 0.33) * 18,
      breadth: 0.92 + near * 1.95,
      alpha: 0.51 + near * 0.4,
    };
  });
  let last;
  for (let i = 0; i < n; i++) {
    const y = i * h;
    const p = localRegion(0, y, width, h, (g, t) => {
      if (t !== last) {
        last = t;
        const d = travel(t);
        for (const f of flakes) {
          f.px = (width + 42) * part(f.x - (f.speed * d) / (width + 42)) - 21 + 5 * sin(t * 2 + f.angle);
          f.py = (height + 36) * part(f.y + (f.fall * t) / (height + 36)) - 18 + 6 * cos(t * 2.6 + f.angle);
        }
      }
      const force = pressure(t);
      g.lineCap = 'round';
      for (const f of flakes) {
        const py = f.py - y;
        if (py < -10 || py > h + 10) continue;
        const dx = f.speed * 0.03 * force,
          dy = -f.fall * 0.027;
        g.globalAlpha = f.alpha * (0.87 + 0.13 * cos(f.angle + t * 2));
        if (f.breadth > 1.5) line(g, '#41394d57', f.breadth + 0.95, f.px, py + 0.86, dx, dy);
        line(g, '#fff', f.breadth, f.px, py, dx, dy);
      }
    });
    p.kind = 'squall';
    p.density = 1.2;
  }
  return still => {
    silk.style.visibility = still ? 'visible' : 'hidden';
  };
}
