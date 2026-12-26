// Wind travels from the outer court towards the great hall. The bronze
// shell stays on its pin. Only the suspended tongue and leaf catch the air.
function courtWind(t) {
  return 0.38 + 0.31 * sin(0.93 * t) + 0.18 * sin(1.57 * t + 0.63);
}
const pins = [
  [162, 805, 0.76],
  [519, 810, 0.76],
  [588, 1242, 0.84],
  [94, 1341, 0.88],
  [187, 2264, 1.18],
];
const bell = [
  ['M0 0V12', 'none', '#4a3022'],
  ['M-8 26Q-4 22 -5 17C-6 9 6 9 5 17Q4 22 8 26Q0 23 -8 26Z', '#77522d', '#503625'],
  ['M-5 20Q0 18 5 20M-3 17V14M-7 25Q0 22 7 25', 'none', '#ffdb86'],
];
const tongue = [
  ['M0 24V40', 'none', '#523627'],
  ['M0 31Q-6 28 0 24Q6 28 0 31M0 36Q7 40 7 45L0 55L-7 45Q-7 40 0 36Z', '#36615a', '#4d341e'],
  ['M0 38V52M-5 44L0 48L5 44', 'none', '#ecc57b'],
];

// 宮城初曉. Follow the paving through a succession of courts. The threshold
// between 12 and 13 and the final turn on the terrace are part of the route.
const scene = {
  number: 13,
  name: '宮城初曉',
  theme: '雙車錯',
  title: [36, 65, 0.8],
  poem: [74, 2749, 0.98],
  seal: [164, 167],
  arrival: [527, 294],
  arrivalFocus: 300,
  slipAt: 143,
  breeze: 0.61,
  pressure: courtWind,
  landing: `<g id="chimes" stroke-linejoin="round" stroke-width="1.48">
  ${pins.map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${[...bell, ...tongue].map(([d, c, s]) => `<path d="${d}" fill="${c}" stroke="${s}"/>`).join('')}</g>`).join('')}</g>`,
  brocade: `<path d="M-34 17H34V22H-34ZM-26 15V-4H26V15M-14 15V-4M14 15V-4M-37 -10Q-25 -10 -18 -21H18Q25 -10 37 -10Q30 -5 21 -5H-21Q-30 -5 -37 -10ZM-20 -24L-18 -21H18L20 -24M-14 -19L-23 -9M-8 -19L-12 -9M-2 -19V-9M4 -19L6 -9M11 -19L17 -9M16 -19L24 -9M-8 16V6H8V16M0 6V16M-7 10H7M-11 26H11"/>`,
  finish: `<g id="first-light">
    <radialGradient id="daybreak"><stop stop-color="#fff9bc" stop-opacity=".88"/><stop offset="1" stop-color="#ffb646" stop-opacity="0"/></radialGradient>
    <ellipse cx="529" cy="277" rx="99" ry="58" fill="url(#daybreak)"/>
    <path d="M510 254H523V278H510ZM525 254H536V278H525ZM539 254H549V278H539ZM497 255H507V278H497Z" fill="#fff0a7" opacity=".84"/>
    <path d="M501 254V278M516 254V278M531 254V278M544 254V278M497 260H549M497 271H549" fill="none" stroke="#c68331" stroke-width="1.3" opacity=".82"/>
    <path d="M494 293H554L563 297H479ZM473 300H535L516 303H469ZM454 319H499L491 321H450Z" fill="#fff3b2"/>
  </g>`,
  stops: [
    [285, 2914, 116],
    [457, 2722, -117],
    [270, 2540, 116],
    [423, 2356, -109],
    [271, 2176, 120],
    [430, 1995, -116],
    [316, 1816, 116],
    [392, 1642, -116],
    [315, 1477, 115],
    [203, 1310, 109],
    [326, 1146, -109],
    [348, 975, 105, 161],
    [375, 673, -104],
    [557, 546, 108, 52],
    [412, 425, -122, 52],
  ],
  path: [
    'C311 2810 416 2845',
    'C476 2622 283 2640',
    'C231 2450 412 2450',
    'C476 2247 232 2282',
    'C262 2060 417 2100',
    'C436 1908 312 1911',
    'C315 1743 379 1720',
    'C411 1566 366 1517',
    'C279 1427 187 1394',
    'C221 1237 281 1239',
    'C354 1093 338 1022',
    // Pass through the opening and behind both tiers of tiles.
    'Q342 931 356 893L377 825M366 692L',
    'C393 611 529 632',
    'C578 477 448 492',
    'L466 308Q470 299',
  ],
  thread: d => `<path d="${d}" stroke="#883827" stroke-width="4.1" opacity=".9"/>
    <path d="${d}" stroke="#ffde8a" stroke-width="1.75" stroke-dasharray="19 5 8 4"/>
    <path d="${d}" stroke="#ad4226" stroke-width="6" stroke-dasharray=".2 35.8"/>
    <path d="${d}" stroke="#ffe495" stroke-width="2.6" stroke-dasharray=".2 35.8"/>`,
  foot: ([x, y]) => `<g transform="translate(${x} ${y})" stroke-linejoin="round">
    <path d="M-72 6L-31 -2L28 0L12 6Z" fill="#652f21" opacity=".31"/>
    <path d="M-31 2L-27 -3H27L31 2V6H-31Z" fill="#ecd3b1" stroke="#804629" stroke-width="1.4"/>
    <path d="M-31 2H31M-25 4H-11M11 4H25" stroke="#b07a53" stroke-width="1.1"/>
    <path d="M-28 -3H28L31 1H-31Z" fill="#fff2d3" />
    <path d="M-15 0L-10 -5H10L15 0L11 4H-11Z" stroke="#793a25" fill="#bf803c" stroke-width="1.4"/>
    <path d="M-12 0H12M-6 -3H7" stroke="#ffce6a" stroke-width="1.3"/>
  </g>`,
};

function windBells() {
  const shape = pieces => pieces.map(([d, fill, stroke]) => [new Path2D(d), fill, stroke]);
  const body = shape(bell),
    leaf = shape(tongue);
  function render(g, pieces) {
    for (const [d, fill, stroke] of pieces) {
      if (fill !== 'none') {
        g.fillStyle = fill;
        g.fill(d);
      }
      g.strokeStyle = stroke;
      g.stroke(d);
    }
  }
  for (const [i, [x, y, k]] of pins.entries()) {
    region(x - 39, y - 2, 78, 72, (g, t) => {
      const u = t - y * 0.00047;
      const angle =
        courtWind(u) * 0.64 +
        (0.14 + 0.16 * courtWind(u - 0.76)) * sin(4.12 * u + 0.48 * i) +
        0.061 * sin(6.87 * u);
      g.translate(x, y);
      g.scale(k, k);
      g.lineWidth = 1.48;
      g.lineJoin = 'round';
      g.rotate(angle * 0.12);
      render(g, body);
      g.translate(0, 24);
      g.rotate(angle);
      g.scale(0.7 + 0.3 * cos(4 * angle), 1);
      g.translate(0, -24);
      render(g, leaf);
    }).kind = 'bell';
  }
  const rest = document.getElementById('chimes');
  return still => {
    rest.style.visibility = still ? 'visible' : 'hidden';
  };
}

// Follow thin threads of incense up from the holes in the bronze cover.
// An eddy spreads and flattens as the smoke cools. The lower end stays put.
function incense(x, y, k, delay) {
  const p = region(x - 216 * k, y - 221 * k, 260 * k, 232 * k, (g, t) => {
    g.translate(x, y);
    g.scale(k, k);
    const now = t - delay;
    const n = spare ? 21 : 36;
    const thread = g.createLinearGradient(0, 0, 0, -190);
    thread.addColorStop(0, '#ffffe7aa');
    thread.addColorStop(0.47, '#f7ffff4a');
    thread.addColorStop(1, '#fffdf500');
    for (let j = 0; j < 2; j++) {
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const time = now - 4.7 * u;
        const phase = time * 2.41 + j * 1.68;
        const curl = sin(phase - 1.6 * u);
        const drift = (86 + courtWind(now - u * 2.18) * 47) * u * u;
        const px =
          (j ? 6 : -4) * (1 + 0.12 * sin(time)) - drift + u * (23 * curl + 9 * cos(3.58 * time + 1.87 * j));
        const py = -193 * u + 12 * u * cos(phase + 0.28);
        if (i) g.lineTo(px, py);
        else g.moveTo(px, py);
        const strength = smooth((1 - u) * 3) * (0.69 + 0.29 * sin(phase + 1)) * (spare ? 1.36 : 1);
        const r = 4 + u * 23 + 2.4 * u * curl;
        pool(g, px - 2, py, r * 1.42, 7 + 11 * u, '#53596a', 0.22 * strength);
        pool(g, px, py + 2, r, 5.5 + 11 * u, '#f8ffff', 0.38 * strength);
      }
      g.lineWidth = 1.38 + 0.7 * j;
      g.strokeStyle = thread;
      g.stroke();
    }
  });
  p.kind = 'incense';
  p.density = 1;
}

// Register the water to the stones under the arches. The white rail,
// its carved ends and both pillars in front of the water remain untouched.
function moat(x, w, outline, tx, ty) {
  const channel = new Path2D(outline);
  region(x, 1724, w, 135, (g, t) => {
    g.clip(channel);
    g.lineCap = 'round';
    const drift = t + x * 0.023;
    for (let i = 0; i < 10; i++) {
      const y = 1747 + i * 11;
      const u = 2 * drift + i * 0.94;
      const span = 16 + 11 * cos(1.93 * i);
      const start = tx + 9 * sin(u * 0.71) + 13 * sin(u * 1.04 + 0.87 * i);
      line(g, '#35372c46', 4.8, start - 12, y, span + 15, 1.7 * sin(u));
      line(g, '#ffe4b783', 1.7, start, y + 3, span, 1.3 * sin(u + 1));
    }
    wavelets(g, drift, x, 1747, w, 113, 0.94);
    ripple(g, drift, tx, ty, 63, 11, 0.85, 0.22);
    ripple(g, drift, tx + (x ? 81 : -88), 1837, 44, 9, 0.77, 0.19);
  }).kind = 'moat';
}

function installLandscape() {
  cloud(0, 3, 478, 136, 0.53);
  cloud(0, 92, 336, 122, 0.48);
  cloud(344, 0, 380, 96, 0.47);
  incense(349, 374, 0.49, 0.2);
  incense(618, 374, 0.49, 0.74);
  incense(680, 2876, 1.02, 1.4);
  moat(
    0,
    222,
    'M0 1778H144L176 1754Q182 1721 216 1745L214 1767H209L201 1761L195 1771H190V1787L186 1793V1815L162 1831L155 1848H127L118 1835L109 1845V1858H55L45 1839L38 1858H0Z',
    126,
    1804,
  );
  moat(
    515,
    209,
    'M525 1743Q558 1719 569 1757L596 1778H724V1858H686L680 1840L674 1858H612Q595 1842 580 1842V1839L565 1820L550 1815V1780L535 1762L528 1768Z',
    578,
    1795,
  );
  return windBells();
}
