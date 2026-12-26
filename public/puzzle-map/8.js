// Follow the woven scales from the standing waves up to the pearl.
// The last stitch disappears under the mane before reaching the flame.
const scene = {
  number: 8,
  name: '金龍出海',
  theme: '白臉將',
  title: [40, 36, 0.86],
  poem: [48, 2587, 0.94],
  seal: [159, 190],
  // The last visible stitch meets the mane below the cheek.
  arrival: [503, 380],
  arrivalFocus: 182,
  finish: `<circle cx="369" cy="112" r="58" fill="url(#candle)" opacity=".6"/>
    <path d="M348 114Q348 92 369 91" fill="none" stroke="#fffbe5" stroke-linecap="round" stroke-width="3.2"/>`,
  breeze: 0.31,
  slipAt: 132,
  stops: [
    [408, 2814, 109],
    [258, 2613, 115],
    [299, 2414, 106],
    [568, 2262, -103],
    [339, 2107, 113],
    [131, 1909, 117],
    [308, 1724, 104],
    [595, 1570, -109],
    [470, 1342, -108],
    [178, 1183, -101],
    [125, 986, 108],
    [369, 854, -110],
    [540, 737, -96],
    [351, 621, 105],
    [310, 466, 110, 56],
  ],
  path: [
    'C445 2715 354 2655',
    'C105 2548 127 2462',
    'C476 2374 556 2377',
    'C609 2172 452 2142',
    'C215 2063 118 2017',
    'C146 1814 199 1761',
    'C420 1686 575 1674',
    'C626 1447 554 1393',
    'C383 1274 249 1240',
    'C105 1135 90 1055',
    'C173 882 227 868',
    'C464 843 554 807',
    'C552 648 426 637',
    'C253 608 250 523',
    'Q330 453 424 437 Q470 432',
  ],
  // Two-ply silk with ivory couching. Light on the scales is separate.
  thread: d => `<path d="${d}" stroke="#472d21" stroke-width="4.4"/>
    <path d="${d}" stroke="#a42d21" stroke-width="2.8"/>
    <path d="${d}" stroke="#fff3ba" stroke-width="3.2" stroke-dasharray="1 8" stroke-linecap="butt"/>`,
};

// The panel stays taut. The raised parts of the weft catch the light
// differently as the angle changes. Two fixed families of highlights
// lean and recede in place, without a glint travelling up the route.
async function installLandscape() {
  const weft = new Image();
  weft.src = '8-weft.webp';
  await weft.decode();
  const count = 8,
    step = height / count;
  let at, shine;
  for (let i = 0; i < count; i++) {
    const top = i * step;
    const p = region(0, top, width, step, (g, t) => {
      const dy = weft.naturalHeight / count;
      g.drawImage(weft, 0, i * dy, width / 2, dy, 0, top, width, step);
      // Keep neighbouring strips on the same coordinate system. Silk
      // changes fastest along its short ribs, more slowly across the field.
      if (t !== at) {
        at = t;
        const angle = 0.23 * sin(1.12 * t) + 0.09 * sin(0.57 * t);
        const span = height + width * 0.9;
        const lean = 0.57 + angle;
        const end = span / (1 + lean * lean);
        shine = g.createLinearGradient(0, 0, lean * end, end);
        for (let j = 0; j <= 64; j++) {
          const u = (j * span * 0.017) / 64;
          const glint = sin(t * 1.72 + u * 0.71) * cos(u * 2.3 - 1.04 * t);
          const sheen = 0.31 + 0.22 * sin(t * 1.49 + u * 0.8) + 0.14 * cos(1.13 * t + u * 2.4) + 0.24 * glint;
          shine.addColorStop(j / 64, 'rgba(255,255,255,' + saturate(sheen) + ')');
        }
      }
      g.globalCompositeOperation = 'destination-in';
      g.fillStyle = shine;
      g.fillRect(0, top, width, step);
    });
    p.kind = 'thread';
    p.density = spare ? 0.7 : 1;
  }
}
