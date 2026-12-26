// The two rows of guardians stay in place. The player passes from the
// reclining lions to the elephants and horses, then into the clearing.
const scene = {
  number: 11,
  name: '石象秋聲',
  theme: '雙車錯',
  title: [28, 129, 0.79],
  poem: [91, 2783, 1.02],
  seal: [142, 219],
  arrival: [389, 452],
  arrivalFocus: 380,
  slipAt: 218,
  breeze: 0.59,
  brocade: `<path d="M-7 33Q2 24 0 11Q-12 9 -27 -3Q-35 -12 -23 -19Q-12 -28 -4 -22L0 -14L7 -21Q24 -24 29 -10Q38 0 0 11M-22 -12L0 11L-9 -18M-2 -8L0 11L12 -17M0 11L22 -9"/>`,
  finish: `<g id="clearing">
    <ellipse cx="388" cy="450" rx="95" ry="79" fill="url(#candle)" opacity=".6"/>
    <ellipse cx="388" cy="453" rx="61" ry="16" fill="url(#paper)" opacity=".7"/>
    <path d="M350 462l57 -1M356 471l34 -2m-29 -8h17" stroke="#ffffdb" stroke-width="2" opacity=".8"/>
  </g>`,
  stops: [
    [273, 2797, 102],
    [420, 2637, -120],
    [324, 2476, 99, 78],
    [419, 2310, -106],
    [293, 2150, 121],
    [414, 1988, -119],
    [275, 1825, 112],
    [370, 1677, -118],
    [415, 1522, -100],
    [312, 1365, 97],
    [382, 1212, -115],
    [351, 1054, 124],
    [410, 901, -105, 47],
    [350, 738, -115, 99],
    [328, 545, -100, 93],
  ],
  path: [
    'C278 2713 405 2733',
    'C434 2568 350 2532',
    'C325 2413 398 2377',
    'C435 2240 311 2219',
    'C305 2068 411 2069',
    'C412 1928 301 1897',
    'C271 1740 333 1723',
    'Q425 1608',
    'C412 1468 328 1450',
    'C307 1290 363 1270',
    'Q372 1150',
    'C343 974 395 946',
    'Q384 816',
    'Q325 640',
    'Q345 487',
  ],
  thread: d =>
    `<path d="${d}" stroke="#7e3e19" stroke-width="2.7" stroke-dasharray="7 6 4 8 2 6" opacity=".86"/>`,
  decorate(leg, index) {
    const path = leg.firstElementChild;
    const length = path.getTotalLength();
    let stroke = '';
    for (let at = 28; at < length - 12; at += 37 + 7 * Math.sin(index + at)) {
      const p = path.getPointAtLength(at);
      stroke += `<g transform="translate(${p.x} ${p.y}) rotate(${(index * 113 + at * 7) % 360}) scale(${0.54 + p.y / 8450})">
        <path d="M-1 5Q-5 4 -10 -3Q-6 -11 -1 -8L0 -5L2 -8Q9 -8 10 -3L0 5L-2 10Z" fill="${at < 70 ? '#f7b530' : '#cb5728'}" stroke="#834020" stroke-width="1.2"/>
        <path d="M-5 -5L0 5L5 -4" stroke="#ffe2a0" stroke-width="1.3"/></g>`;
    }
    leg.insertAdjacentHTML('beforeend', stroke);
  },
};

// The silk takes the instantaneous breeze. A loose leaf travels the
// integral of that breeze, so the whole avenue feels the same gust.
function gust(t) {
  return 0.56 + 0.23 * Math.sin(t * 0.87) + 0.13 * Math.cos(t * 1.72);
}
scene.pressure = gust;
function drift(t) {
  return 0.56 * t - (0.23 / 0.87) * Math.cos(t * 0.87) + (0.13 / 1.72) * Math.sin(t * 1.72);
}

// Silk painting of a single leaf at rest, with an open notch and forked
// veins. Turning it edge on makes the visible surface narrow and dark.
function fan(g, tilt, size, red) {
  const facing = cos(tilt);
  g.scale(size, size * (0.16 + Math.abs(facing) * 0.84));
  g.lineJoin = 'round';
  g.lineWidth = 0.9;
  g.strokeStyle = red ? '#7b3419' : '#9a5722';
  g.fillStyle = red ? (facing < 0 ? '#c14d1d' : '#e47429') : facing < 0 ? '#dfa139' : '#ffce58';
  g.beginPath();
  g.moveTo(0, 7);
  g.bezierCurveTo(-4, 4, -15, -2, -12, -7);
  g.quadraticCurveTo(-8, -11, -6, -9);
  g.quadraticCurveTo(-1, -13, 0, -5);
  g.quadraticCurveTo(4, -12, 8, -8);
  g.quadraticCurveTo(14, -6, 11, -2);
  g.quadraticCurveTo(8, 2, 0, 7);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(0, 6);
  g.quadraticCurveTo(0, 12, -4, 15);
  g.stroke();
  g.strokeStyle = facing < 0 ? '#d58622' : '#fff0a2';
  g.lineWidth = 0.7;
  g.beginPath();
  for (const x of [-10, -5, 0, 5, 10]) {
    g.moveTo(0, 5);
    g.quadraticCurveTo(0.42 * x, 1, x, -8 + Math.abs(x) / 3);
  }
  g.stroke();
}

function fallingLeaf(x, y, span, drop, duration, phase, size) {
  const seed = noise(y + span);
  const spin = seed * TAU;
  // Allow for lateral flutter, lift, the shadow and the last turn at rest.
  const left = Math.max(0, x - span - 76),
    top = y - 46;
  const patch = region(
    left,
    top,
    Math.min(width, x + 78) - left,
    Math.min(height, y + drop + 54) - top,
    (g, t) => {
      const age = part(t / duration + phase);
      const u = Math.min(1, age / 0.79);
      const elapsed = u * duration * 0.79;
      const q = spin + elapsed * (2.48 + 0.98 * seed);
      const flex = 1 - smooth((u - 0.74) * 3.85);
      const travel = drift(t) - drift(t - elapsed);
      const lateral = span * (0.63 * u + (0.37 * travel) / (0.56 * duration * 0.79));
      const px = x - lateral + (21 + size * 11) * sin(q) * flex;
      const py = y + drop * u * (0.76 + 0.24 * u) + flex * 12 * cos(q * 1.9);
      const a = smooth(age * 9) * smooth((1 - age) * 9);
      const distance = 1 - u;
      // A soft, displaced shadow catches up only in the last third of flight.
      if (distance < 0.38)
        pool(
          g,
          px - 24 * distance,
          py + 65 * distance + 2,
          size * (15 + 40 * distance),
          size * (5 + 31 * distance),
          '#723919',
          a * 0.46 * (1 - distance / 0.38),
        );
      g.globalAlpha = a * 0.94;
      g.translate(px, py);
      g.rotate(spin + 1.5 * sin(q - 0.45) * flex + elapsed * 1.19);
      fan(g, flex * (spin + elapsed * 3.57) + 0.86 * (1 - flex), size, seed < 0.24);
    },
  );
  patch.kind = 'leaf';
  patch.density = spare ? 0.8 : 1.2;
}

// Broad bands of broken sunlight cross the empty paving. They stay off
// the faces of the stone animals and break up when the branches lift.
function sunbreak(x, y, w, seed) {
  const patch = region(x - w, y - 78, w * 2, 156, (g, t) => {
    const angle = sin(0.9 * t + seed) + gust(t) * 0.78;
    for (let i = 0; i < 9; i++) {
      const s = noise(i + seed * 5);
      const px = x + (0.52 - s) * w * 1.44 - 16 * angle + 7 * cos(t * 1.37 + i);
      const py = y + 31 * sin(seed + 3.56 * i) - 8 * cos(i + t);
      const alpha = 0.22 + 0.17 * sin(1.8 * i + angle * 1.46 + t * 0.73);
      pool(g, px, py, (0.14 + 0.065 * s) * w, 6 + 8 * s, '#ffffca', alpha);
    }
  });
  patch.kind = 'sun';
  patch.density = spare ? 0.6 : 0.88;
}
function installLandscape() {
  // Start a fall at a real overhanging branch. Intervals are staggered
  // and a leaf can come to rest for a moment before the next detaches.
  const leaves = [
    [451, 109, 150, 233, 6.75, 0.09, 0.51],
    [589, 277, 154, 222, 5.38, 0.69, 0.48],
    [475, 560, 158, 205, 5.77, 0.24, 0.48],
    [378, 603, 103, 259, 7.43, 0.02, 0.55],
    [577, 919, 155, 248, 5.24, 0.41, 0.59],
    [377, 940, 136, 218, 7.21, 0.78, 0.55],
    [297, 1035, 109, 174, 5.91, 0.27, 0.58],
    [620, 1140, 186, 313, 6.94, 0.64, 0.68],
    [498, 1563, 128, 252, 6.53, 0.09, 0.69],
    [549, 1662, 238, 268, 5.81, 0.62, 0.76],
    [632, 1780, 184, 264, 7.25, 0.32, 0.7],
    [584, 2018, 226, 282, 6.22, 0.45, 0.75],
    [524, 2126, 236, 238, 7.18, 0.17, 0.6],
    [614, 2203, 157, 403, 7.78, 0.8, 0.85],
    [560, 2600, 281, 222, 6.45, 0.25, 0.98],
    [438, 2784, 153, 207, 7.27, 0.61, 0.96],
    [634, 2709, 211, 237, 5.36, 0.12, 1.08],
  ];
  for (const leaf of leaves) fallingLeaf(...leaf);
  [521, 866, 1156, 1518, 1800, 2085, 2302, 2583, 2783].forEach((y, i) =>
    sunbreak(361, y, 81 + y * 0.042, i + 1),
  );
}
