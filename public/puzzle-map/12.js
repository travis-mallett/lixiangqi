// The path follows open glaze. The painter works at the lowest bench,
// below the long ramp, the potter at the wheel in the foreground.
const scene = {
  number: 12,
  name: '青花窯火',
  theme: '雙車錯',
  title: [41, 115, 0.91],
  poem: [53, 2825, 0.93],
  seal: [182, 199],
  arrival: [318, 484],
  arrivalFocus: 363,
  slipAt: 186,
  breeze: 0.43,
  brocade: `<path d="M-36 -8Q-20 -2 0 -4T36 -8M-33 -9Q-21 5 -8 8L-6 14H7L9 8Q24 5 33 -9M-22 -6Q-20 -16 -12 -12Q-13 -22 -5 -15Q0 -27 5 -15Q13 -22 12 -12Q20 -16 22 -6M0 -4Q-13 -14 -4 -12L0 -16L4 -12Q13 -14 0 -4M-22 -5L-13 2H12L22 -5"/>`,
  finish: `<g id="first-firing">
    <ellipse cx="443" cy="443" rx="58" ry="46" fill="url(#candle)" opacity=".29"/>
    <ellipse cx="438" cy="465" rx="57" ry="13" fill="url(#candle)" opacity=".55"/>
    <path d="M414 444Q418 423 437 421M442 421Q458 421 466 433M411 464L433 464M437 464L460 462M420 470L434 469" stroke="#ffb463" stroke-width="2" opacity=".77" fill="none"/>
  </g>`,
  stops: [
    [288, 2943, 108, 69],
    [498, 2748, 111],
    [473, 2554, 111],
    [391, 2362, -110, 88],
    [338, 2170, -107],
    [363, 1979, -99, 48],
    [306, 1811, -116],
    [228, 1640, -115],
    [275, 1483, -116, 59],
    [518, 1328, -117, 75],
    [418, 1138, -107],
    [382, 965, 102],
    [399, 803, -104, 49],
    [235, 681, 104],
    [145, 530, 102, 85],
  ],
  path: [
    'Q436 2794',
    'Q524 2668',
    'Q458 2451',
    'L370 2280 Q328 2226',
    'Q333 2082',
    'Q283 1920',
    'L293 1757 Q292 1707',
    'Q187 1582',
    'L372 1427 L448 1368 Q476 1352',
    'L594 1267 L629 1170 Q525 1137',
    'L314 1059 Q320 1031',
    'Q421 899',
    'L347 731 Q312 701',
    'Q131 602',
    'L190 464 Q247 466',
  ],
  thread: d => `<path d="${d}" stroke="#6591cf" stroke-width="6" opacity=".25"/>
    <path d="${d}" stroke="#143f90" stroke-width="2.25" stroke-dasharray="27 5 8 6 2 5 16 3"/>
    <path d="${d}" stroke="#315ba6" stroke-width="3.9" stroke-dasharray=".5 37 1 57"/>`,
  foot: ([x, y]) => `<g transform="translate(${x} ${y})">
    <ellipse rx="38" ry="7.4" fill="#597ab3" opacity=".22"/>
    <path d="M-36 2L-17 -1M-29 4L-15 4M-9 6H14M17 3L28 2" stroke="#3a64aa" stroke-width="1.5"/>
    <path d="M-16 3L-13 -4L-8 -6H8L13 -4L16 3Q2 7 -16 3" stroke="#1c458b" stroke-width="1.3" fill="#f1f6ff"/>
    <path d="M-14 0Q0 3 14 0M-8 -4H8" stroke="#436cb2" stroke-width="1.6"/>
    <ellipse cy="-5" rx="5" ry="1.4" fill="#252f56"/>
  </g>`,
};

// The revolving surface is a flat disc seen obliquely. Throw the rings
// once in plan view and rotate them *before* projecting onto the wheel.
// The tracing follows the backs of the hands and the foot of the bowl.
function throwBowl() {
  const face = new Path2D(
    'M145 2621Q144 2602 178 2591L203 2601Q235 2622 257 2621L258 2626Q276 2633 298 2626L299 2621Q323 2611 331 2598L335 2575C378 2585 409 2598 409 2621C409 2650 350 2674 276 2674C202 2674 145 2651 145 2621Z',
  );
  const plate = document.createElement('canvas');
  plate.width = plate.height = spare ? 248 : 392;
  const brush = plate.getContext('2d');
  brush.scale(plate.width / 280, plate.height / 280);
  brush.translate(140, 140);
  brush.lineCap = 'round';
  for (let i = 0; i < 225; i++) {
    const r = 23 + noise(i + 73) * 109,
      angle = noise(i * 5 + 33) * TAU;
    brush.strokeStyle = i % 3 === 0 ? '#193d94' : '#ffffff';
    brush.lineWidth = 0.6 + noise(i * 2 + 91) * 5;
    brush.globalAlpha = 0.12 + noise(i * 7 + 63) * 0.38;
    brush.beginPath();
    brush.arc(0, 0, r, angle, angle + 0.06 + noise(i * 3 + 71) * 0.86);
    brush.stroke();
  }
  // Wash left by a wet finger and two dark seams on the rim.
  for (let j = 0; j < 3; j++) {
    brush.rotate(j === 1 ? 2.36 : 1.82);
    brush.fillStyle = j === 1 ? '#264a99' : '#ebf2ff';
    brush.globalAlpha = 0.67;
    brush.beginPath();
    brush.moveTo(67, 0);
    brush.quadraticCurveTo(110, -2, 132, 8);
    brush.lineTo(132, 13);
    brush.quadraticCurveTo(105, 0, 67, 0);
    brush.fill();
  }
  const layer = region(142, 2568, 270, 110, (g, t) => {
    const spin = 2.6 * t + 0.089 * sin(t * 2.6);
    g.clip(face);
    g.save();
    g.translate(276.5, 2620.7);
    g.scale(1, 0.394);
    g.rotate(spin);
    g.drawImage(plate, -140, -140, 280, 280);
    g.restore();
    // The reflected sky holds its position as wet slip passes through it.
    pool(g, 353, 2640, 43, 8, '#f8fdff', 0.31 + 0.18 * cos(spin * 2));
  });
  layer.kind = 'wheel';
}

function dipVase() {
  const layer = region(551, 956, 146, 36, (g, t) => {
    // The rivulets fall from the edge of the foot. Keep the return ripples
    // behind the near lip, clipped to the foreshortened surface of the glaze.
    g.beginPath();
    g.ellipse(622, 979, 65, 9.9, -0.036, 0, TAU);
    g.clip();
    for (let i = 0; i < 3; i++) {
      const u = part(0.68 * t + i / 3);
      const r = 2 + 62 * u;
      const v = 976 + 1.2 * sin(t + i);
      g.globalAlpha = envelope(u) * 0.76;
      for (const side of [-1, 1]) {
        g.beginPath();
        g.ellipse(608, v + side * 0.69, r, r * 0.165, -0.028, 0, TAU);
        g.strokeStyle = side < 0 ? '#4263ab' : '#ffffff';
        g.lineWidth = 1.8 - u;
        g.stroke();
      }
    }
  });
  layer.kind = 'glaze';
  const drips = region(597, 957, 25, 26, (g, t) => {
    for (let i = 0; i < 3; i++) {
      const f = part(t * (1.29 + i * 0.29) + 0.47 * i),
        x = 601 + 5.6 * i;
      const y = 961 + 15 * f * f;
      g.globalAlpha = 0.87;
      line(g, '#f9fdff', 1.4, x, 961, 0, y - 961);
      pool(g, x, y, 2.2, 3.2, '#ffffff', 1);
      line(g, '#7189bf', 1.05, x + 1.2, y - 3, 0, 2.1);
    }
  });
  drips.kind = 'drips';
}

function fireKiln() {
  const grate = new Path2D('M423 451L424 441Q438 414 461 433L462 458L425 459V455L447 453L448 449Z');
  const layer = region(383, 385, 126, 117, (g, t) => {
    const draft = 0.51 + 0.21 * sin(t * 4.2) + 0.12 * sin(t * 7.2 + 3) + 0.1 * cos(t * 11.76);
    pool(g, 444, 445, 60, 53, '#d13f19', 0.2 + draft * 0.34);
    pool(g, 446, 456, 48, 22, '#ffb54f', draft * 0.56);
    g.clip(grate);
    for (let i = 0; i < 6; i++) {
      const x = 429 + i * 5.4;
      const a = sin(t * 6.7 + i * 2.27) + 0.6 * sin(t * 9.1 - i);
      const h = (progress === 15 ? 15 : 9) + draft * 10 + a * 5 + (i % 3) * 2;
      g.globalAlpha = 0.76;
      g.fillStyle = ['#ee7739', '#ffeab5', '#ffb15e'][i % 3];
      g.beginPath();
      g.moveTo(x - 5, 458);
      g.bezierCurveTo(x - 7, 450, x + 3, 447, x + a * 4, 457 - h);
      g.bezierCurveTo(x + 4, 451 - h * 0.6, x + 7, 457 - h * 0.35, x + 4, 458);
      g.fill();
    }
  });
  layer.kind = 'kiln';
  // The plume starts inside the chimney. Its base stays narrow as
  // successive wisps rise, bend left and spread into open porcelain.
  const smoke = region(328, 0, 390, 104, (g, t) => {
    for (let i = 0; i < 2; i++) {
      const ink = i ? '#224d9e' : '#7798cd';
      const drift = t * 1.29 + i * 1.1;
      const head = 687 + 3 * i;
      const step = spare ? 25 : 38;
      for (let j = 0; j < step; j++) {
        const u = j / step;
        const turn = sin(10 * u - drift) + 0.53 * sin(21 * u - 1.85 * drift);
        const x = head - (270 - i * 42) * u * u + u * turn * 19;
        const y = 76 - (42 - 5 * i) * (1 - Math.exp(-u * 6)) + u * turn * 19;
        const alpha =
          ((0.118 + 0.039 * cos(24 * u - drift * 3)) * (1 - smooth((u - 0.48) * 1.93)) * 38) / step;
        pool(g, x, y, 4.6 + u * 43, 5 + u * 18, ink, alpha);
      }
    }
  });
  smoke.kind = 'smoke';
}

// The last taper of each bamboo spray is painted once at rest. Use
// the same ink shapes under a travelling bend when the draft picks up.
const shoots = [
  [106, 522, 0.67, -0.34],
  [54, 1108, 0.77, 0.21],
  [118, 1561, 0.74, -0.56],
  [206, 1747, 0.57, 0.06],
  [210, 1988, 0.79, -0.22],
  [280, 2202, 0.53, -0.44],
];
const blades = [
  [0, -0.74, 0.88],
  [0, -0.04, 1.02],
  [0, 0.83, 0.87],
  [1, -0.31, 0.9],
  [1, 0.38, 1.12],
  [1, 1.02, 0.86],
  [1, 1.51, 0.95],
];
const leafInk = 'M0 0Q10 -3 26 1Q40 6 54 17Q38 8 26 8Q11 7 0 0';
const petioles = [
  ['#183981', 1.6, 'M0 0Q18 -10 45 -9'],
  ['#284c91', 1.1, 'M13 -6Q23 3 31 9'],
];
function bamboo(i, t) {
  const { sin, cos } = Math;
  const breeze = sin(t * 1.93 + i * 1.67) + 0.4 * cos(t * 3.27 - i);
  const pose = -0.067 * breeze;
  const leaves = blades.map(([node, angle, k], j) => {
    const a = angle + pose + 0.112 * sin(t * 2.51 + i + node) + 0.062 * cos(3.42 * t - j * 0.54);
    const [x, y] = node ? [44, -9] : [28, 7];
    return [x, y, a, k, ['#2e58a5', '#537dc2', '#1a4393'][j % 3]];
  });
  return { pose, leaves };
}
scene.landing =
  '<g id="sprays">' +
  shoots
    .map(([x, y, k, tilt], i) => {
      const { pose, leaves } = bamboo(i, 0);
      return `<g transform="translate(${x} ${y}) scale(${k}) rotate(${((tilt + pose) * 180) / Math.PI})">
    ${petioles.map(([c, w, d]) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none"/>`).join('')}
    ${leaves.map(([a, b, r, s, c]) => `<path d="${leafInk}" transform="translate(${a} ${b}) rotate(${(r * 180) / Math.PI}) scale(${s})" fill="${c}" stroke="#254489" stroke-width=".8" opacity=".83"/>`).join('')}
  </g>`;
    })
    .join('') +
  '</g>';

function animateBamboo() {
  const rest = document.getElementById('sprays');
  const leaf = new Path2D(leafInk);
  const stems = petioles.map(([c, w, d]) => [c, w, new Path2D(d)]);
  for (const [i, [x, y, k, tilt]] of shoots.entries()) {
    const p = region(x - 16, y - 77, 133, 165, (g, t) => {
      const { pose, leaves } = bamboo(i, t);
      g.translate(x, y);
      g.scale(k, k);
      g.rotate(tilt + pose);
      for (const [c, w, d] of stems) {
        g.lineWidth = w;
        g.strokeStyle = c;
        g.stroke(d);
      }
      g.lineWidth = 0.8;
      g.strokeStyle = '#254489';
      g.globalAlpha = 0.83;
      for (const [a, b, r, s, c] of leaves) {
        g.save();
        g.translate(a, b);
        g.rotate(r);
        g.scale(s, s);
        g.fillStyle = c;
        g.fill(leaf);
        g.stroke(leaf);
        g.restore();
      }
    });
    p.kind = 'bamboo';
  }
  return still => {
    rest.style.visibility = still ? 'visible' : 'hidden';
  };
}
function installLandscape() {
  throwBowl();
  dipVase();
  fireKiln();
  return animateBamboo();
}
