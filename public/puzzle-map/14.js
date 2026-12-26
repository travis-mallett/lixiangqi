// The ground is a painted wall. A pearl border picks up the turns of the
// drapery, giving the two musicians room to look across the sky at one another.
const scene = {
  number: 14,
  name: '雲外清音',
  theme: '雙車錯',
  title: [28, 72, 0.76],
  poem: [52, 2635, 0.98],
  seal: [159, 163],
  arrival: [360, 277],
  arrivalFocus: 300,
  slipAt: 159,
  breeze: 0.75,
  brocade: `<circle r="7"/><circle r="3"/>${Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${45 * i})" d="M0 -8Q-11 -14 -4 -22L0 -27L4 -22Q11 -14 0 -8L0 -18M6 -22L12 -29L11 -17"/>`).join('')}`,
  // The edging alternates above and beneath the wide painted scarves.
  landing: `<defs><clipPath id="folds">
    <path clip-rule="evenodd" d="M0 0H724V3041H0Z
      M199 474Q233 439 274 443L274 477Q238 483 222 522L199 524Z
      M352 580Q380 627 416 617L416 652Q374 647 336 610Z
      M274 1095Q307 1095 367 1110L343 1137Q302 1113 274 1117Z
      M529 1941Q566 1948 609 1967L584 2011Q562 1981 521 1964Z
      M172 2447Q215 2446 253 2427L262 2411Q211 2425 172 2421Z"/>
  </clipPath></defs>`,
  finish: `<g id="lotus-heart" transform="translate(496 170)">
    <circle r="42" fill="#e5a233" opacity=".18"/>
    <circle r="23" fill="none" stroke="#f9da82" stroke-width="3.3"/>
    ${Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${45 * i})"><path d="M-3 -25C-13 -35 -11 -48 0 -54Q17 -39 3 -25" fill="none" stroke="#f4d38c" stroke-width="1.55"/><circle cy="-30" r="3.3" fill="#ffdf8c"/></g>`).join('')}
    <circle r="9" fill="#ffcc62" stroke="#fff5ce" stroke-width="2.2"/>
  </g>`,
  stops: [
    [347, 2940, 115],
    [257, 2749, 107, 98],
    [350, 2564, -117],
    [193, 2378, 109],
    [414, 2182, -111],
    [561, 1990, 103, 95],
    [505, 1760, 106],
    [558, 1553, -105],
    [413, 1365, -111],
    [244, 1180, -109],
    [414, 1040, 118, 47],
    [193, 894, -104],
    [260, 729, -112, 58],
    [365, 560, -102],
    [246, 401, -102, 42],
  ],
  path: [
    'C390 2857 283 2820',
    'C228 2666 358 2648',
    'C338 2462 187 2513',
    'C209 2246 396 2314',
    'C486 2129 520 2063',
    'C626 1891 529 1851',
    'C477 1693 573 1632',
    'C559 1464 486 1409',
    'C356 1301 220 1292',
    'C251 1104 384 1126',
    'C331 1011 203 1040',
    'C173 807 248 810',
    'C271 677 418 689',
    'C326 510 195 509',
    'Q271 328',
  ],
  thread: d => `<g clip-path="url(#folds)"><path d="${d}" stroke="#7a321f" stroke-width="5" opacity=".63"/>
    <path d="${d}" stroke="#fce4a4" stroke-width="2" />
    <path d="${d}" stroke="#fbeabe" stroke-width="6" stroke-dasharray=".1 18" /></g>`,
  foot: ([x, y]) => `<g transform="translate(${x} ${y})" stroke="#743829" stroke-width="1.4">
    <path d="M-49 4Q-56 -1 -41 -4Q-32 -12 -24 -5C-20 -15 -6 -12 -3 -5Q8 -12 15 -3Q22 -9 30 -2L54 5Q36 2 33 7T16 8Q1 18 -12 9Q-19 15 -26 7Z" fill="#dfbb89"/>
    <path d="M-38 0Q-30 -8 -23 -1Q-14 -12 -8 -2Q-1 -6 5 -1Q9 -4 18 2L31 4Q15 11 9 5Q3 10 -5 5Q-17 10 -20 4Z" fill="#638778"/>
    <path d="M-28 1Q-15 3 -16 0Q-9 6 0 2L17 4" stroke="#fce1a4" stroke-width="2"/>
  </g>`,
};

// Integrate directions along a length of silk. A gust travels out from
// the fastening. Twist narrows the cloth, revealing the reverse face.
// Everything attached to a musician ends at the instrument, clear of hands.
function streamer(x, y, dir, length, phase, front, reverse, turns, slope, width) {
  const patch = region(dir < 0 ? x - length - 14 : x - 24, y - 56, length + 38, length + 79, (g, t) => {
    const n = spare ? 25 : 38;
    const ds = length / n;
    const left = [],
      right = [],
      seam = [],
      faces = [];
    let a = x,
      b = y;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const f = t - 1.27 * u + phase;
      const lift = 0.93 * sin(u * TAU * turns - 1.1 + 0.34 * sin(f * 1.66));
      const theta =
        dir *
        (slope + lift + 0.38 * sin(2.22 * f - 3.3 * u) + 0.13 * sin(f * 3.9 + 1.78 * u)) *
        smooth(0.47 + u * 6);
      const dx = sin(theta),
        dy = cos(theta);
      if (i) {
        a += ds * dx;
        b += ds * dy;
      }
      const turn = cos(u * 4.25 + 0.93 * sin(f * 2.09 + 0.2) + u * 0.67);
      const w = width * (4.1 + 3.85 * smooth(u * 4)) * (1 - smooth((u - 0.83) * 5.9)) * turn;
      faces.push(turn > 0 ? front : reverse);
      left.push([a - w * dy, b + w * dx]);
      right.push([a + w * dy, b - w * dx]);
      seam.push([a - 0.55 * w * dy, b + 0.55 * w * dx]);
    }
    g.lineJoin = 'round';
    for (let i = 0; i < n;) {
      let j = i + 1;
      while (j < n && faces[j] === faces[i]) j++;
      g.fillStyle = faces[i];
      g.globalAlpha = 0.87;
      g.beginPath();
      g.moveTo(...left[i]);
      for (let k = i + 1; k <= j; k++) g.lineTo(...left[k]);
      for (let k = j; k >= i; k--) g.lineTo(...right[k]);
      g.closePath();
      g.fill();
      i = j;
    }
    g.globalAlpha = 0.96;
    for (const edge of [left, right, seam]) {
      g.beginPath();
      g.moveTo(...edge[0]);
      for (let i = 1; i <= n; i++) g.lineTo(...edge[i]);
      g.strokeStyle = edge === seam ? '#f9d798' : '#7b331f';
      g.lineWidth = edge === seam ? 0.97 : 1.45;
      g.stroke();
    }
    g.fillStyle = '#ffc876';
    g.strokeStyle = '#8d3b21';
    g.beginPath();
    g.arc(x, y, 4.3, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = '#a74626';
    g.beginPath();
    g.arc(x, y, 1.75, 0, TAU);
    g.fill();
  });
  patch.kind = 'tie';
}

// A small offering follows the eddy in each open interval of the mural.
// A blossom presents its edge to the viewer before opening out again.
function offerings(x, y, w, h, period, phase, dir) {
  const patch = region(x, y, w, h, (g, t) => {
    for (let i = 0; i < (spare ? 2 : 3); i++) {
      const seed = phase + i * 3.77;
      const u = part(t / (period + 1.27 * i) + phase + i * 0.353);
      const turn = TAU * u + seed;
      const sway = 0.12 * sin(turn * 1.35) + 0.077 * cos(2.7 * turn);
      const a = x + w * (0.5 + dir * ((u - 0.5) * 0.56 + sway));
      const b = y + 26 + (h - 52) * u + 12 * cos(turn * 1.69);
      const size = (i ? 0.87 : 1.02) * (0.86 + 0.22 * sin(turn + 0.17));
      g.save();
      g.translate(a, b);
      g.rotate(1.9 * turn + 0.8 * sin(3 * turn));
      g.scale(size, size * (0.21 + 0.79 * Math.abs(cos(1.81 * turn))));
      g.globalAlpha = 0.94 * envelope(u);
      g.fillStyle = i === 2 ? '#ffbd61' : '#ffe3b3';
      g.strokeStyle = '#762e1b';
      g.lineWidth = 1.2;
      const count = i ? 1 : 5;
      for (let k = 0; k < count; k++) {
        g.rotate(TAU / count);
        g.beginPath();
        g.moveTo(0, 1);
        g.bezierCurveTo(-6, -3, -8, -13, 0, -10);
        g.bezierCurveTo(9, -15, 6, -3, 0, 1);
        g.fill();
        g.stroke();
        line(g, '#b95833', 1.35, 0, 0, 1, -6);
        g.strokeStyle = '#762e1b';
        g.lineWidth = 1.2;
      }
      if (!i) {
        g.beginPath();
        g.arc(0, 0, 2.56, 0, TAU);
        g.fillStyle = '#e6a431';
        g.fill();
        g.stroke();
      }
      g.restore();
    }
  });
  patch.kind = 'flower';
  patch.density = 1;
}

function installLandscape() {
  streamer(483, 565, -1, 142, 0.21, '#bf5140', '#ecaf70', 1.22, 0.69, 0.74);
  streamer(314, 1463, 1, 184, 1.44, '#668978', '#eac68e', 0.77, 0.76, 0.9);
  streamer(667, 2600, -1, 217, 3.64, '#c6623b', '#8b9b7b', 1, 0.92, 1.15);
  offerings(82, 99, 203, 319, 9.6, 0.55, -1);
  offerings(14, 522, 187, 354, 8.9, 0.02, 1);
  offerings(363, 879, 258, 304, 8.3, 0.76, -1);
  offerings(238, 1175, 219, 223, 9.4, 0.46, 1);
  offerings(469, 1571, 240, 258, 8.25, 0.17, -1);
  offerings(38, 1976, 263, 326, 10.3, 0.62, 1);
  offerings(365, 2178, 275, 331, 9.5, 0.33, -1);
  offerings(12, 2487, 218, 312, 9.1, 0.81, 1);
  offerings(387, 2704, 256, 276, 8.6, 0.29, 1);
}
