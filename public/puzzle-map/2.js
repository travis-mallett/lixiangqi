// 雪庭待月 · Each stop is [pole x, pole y, portrait offset, optional lift].
// The path gives the two cubic controls between each pair of feet, then the arrival.
const scene = {
  number: 2,
  name: '雪庭待月',
  breeze: 0.265,
  arrival: [469, 446],
  stops: [
    [158, 2995, 98, 102],
    [480, 2923, 92],
    [215, 2696, 95],
    [135, 2527, -84],
    [304, 2351, -94],
    [483, 2161, 102],
    [212, 1935, -97],
    [491, 1716, 89, 101],
    [238, 1516, -94],
    [449, 1322, 96],
    [291, 1117, 116, 74],
    [416, 963, 104],
    [307, 807, -98],
    [248, 659, -95],
    [382, 496, -96],
  ],
  path: [
    [269, 3004, 410, 2998],
    [497, 2814, 338, 2725],
    [93, 2679, 84, 2594],
    [138, 2432, 226, 2418],
    [450, 2302, 505, 2282],
    [478, 2071, 264, 2030],
    [240, 1874, 462, 1767],
    [490, 1650, 284, 1572],
    [250, 1465, 455, 1402],
    [432, 1221, 283, 1230],
    [238, 1039, 333, 1048],
    [445, 882, 399, 836],
    [288, 743, 241, 715],
    [300, 611, 432, 602],
    [405, 476, 461, 486],
  ],
  characterTile: 3,
  futureScale: 0.82,
};

function trail(i, [x, y], bend) {
  const [a, b, c, d, e, f] = bend;
  const point = (k, l, m, n, t) =>
    k * (1 - t) ** 3 + 3 * l * t * (1 - t) ** 2 + 3 * m * t * t * (1 - t) + n * t ** 3;
  const number = Math.round((Math.hypot(x - e, y - f) + 12) / 13.2);
  let seed = 189 + i * 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const marks = [];
  for (let j = 1; j < number; j++) {
    const t = (j + 0.3 * (rand() - 0.5)) / number;
    const dx = (a - x) * (1 - t) ** 2 + 2 * (c - a) * t * (1 - t) + (e - c) * t * t;
    const dy = (b - y) * (1 - t) ** 2 + 2 * (d - b) * t * (1 - t) + (f - d) * t * t;
    const heading = Math.atan2(dy, dx),
      offset = (j % 2 ? -1 : 1) * (1.9 + rand() * 1.5);
    const cx = point(x, a, c, e, t) - Math.sin(heading) * offset,
      cy = point(y, b, d, f, t) + Math.cos(heading) * offset;
    const p = n => n.toFixed(1);
    const accent = j === Math.floor(number * 0.54) && i !== 13;
    marks.push(`<g transform="translate(${p(cx)} ${p(cy)})">
     <g transform="rotate(${p((heading * 180) / Math.PI)})">
      <path d="M-5 0Q-4 -3 .5 -2T5 1Q-2 4 -5 0" fill="#354d68" fill-opacity=".75"/>
      <path d="M-4 .8Q0 3.7 5 .2" fill="none" stroke="#f9eedb" stroke-width="1.15"/>
     </g>
     ${rand() > 0.36 || accent ? `<use href="#${accent ? 'flower' : 'petal'}" transform="translate(${p((rand() - 0.5) * 16)} ${p((rand() - 0.5) * 14)}) rotate(${p(rand() * 360)}) scale(${accent ? 1 : 0.95})"/>` : ''}
    </g>`);
  }
  const attr = i < 2 ? ' mask="url(#blossomBough)"' : i === 13 ? ' clip-path="url(#opening)"' : '';
  return `<g class="leg" id="leg${i + 1}"${attr}>
   <path d="M${x} ${y} C${bend.join(' ')}" stroke="#7b6e61" stroke-width="1.4" stroke-opacity=".33" stroke-dasharray="5 3 14 2"/>
   ${marks.join('')}</g>`;
}

async function installLandscape() {
  const lanterns = document.querySelector('#lamps');

  const lamps = [
    [328, 362, 0.47, 0.6],
    [535, 358, 0.49, 1.7],
    [185, 913, 1, 1.02],
    [554, 1050, 0.83, 2.2],
    [668, 1099, 0.71, 3.7],
  ];
  // One wind field. Short gusts drive the silk; the heavier suspended lamps
  // respond later. Independent phases keep lanterns on different roofs apart.
  const lampImage = new Image();
  lampImage.src = document.getElementById('lamp').getAttribute('href');
  await Promise.allSettled([lampImage.decode()]);
  const painting = document.getElementById('painting');
  const colours = new Map();
  function softLight(g, x, y, w, h, alpha, rgb) {
    let tile = colours.get(rgb);
    if (!tile) {
      tile = document.createElement('canvas');
      tile.width = tile.height = 160;
      const c = tile.getContext('2d');
      const wash = c.createRadialGradient(80, 80, 4, 80, 80, 80);
      wash.addColorStop(0, 'rgb(' + rgb + ')');
      wash.addColorStop(0.37, 'rgba(' + rgb + ',.55)');
      wash.addColorStop(1, 'rgba(' + rgb + ',0)');
      c.fillStyle = wash;
      c.fillRect(0, 0, 160, 160);
      colours.set(rgb, tile);
    }
    const base = g.globalAlpha;
    g.globalAlpha = alpha * base;
    g.drawImage(tile, x - w, y - h, w * 2, h * 2);
    g.globalAlpha = base;
  }
  function seed(n) {
    return () => (n = (n * 16807) % 2147483647) / 2147483647;
  }
  function string(g, x, y, colour, r) {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = colour;
    g.fill();
  }
  function stroke(g, p, colour, w) {
    g.strokeStyle = colour;
    g.lineWidth = w;
    g.stroke(p);
  }
  const tether = new Path2D('M0 0V30');
  const knot = new Path2D('M0 0V20M-4 11L0 6 4 11 0 16ZM-3 13L3 10M3 13L-3 10');
  const tail = new Path2D('M-2 19Q-1 14 2 19L4 43L1 41L0 45L-3 41L-4 43Z');
  const threads = new Path2D('M-1 21L-2 39M0 21L0 43M1 21L2 39');
  function lantern([x, y, k, phase]) {
    const unit = localRegion(x - 94 * k, y - 16 * k, 188 * k, 186 * k, (g, t) => {
      if (!lampImage.naturalWidth) return;
      g.scale(k, k);
      g.translate(94, 16);
      g.lineCap = 'round';
      const weather = t * 0.73 + y * 0.0056 - x * 0.0031;
      const breath = 0.85 + 0.18 * sin(1.23 * t + phase) + 0.2 * sin(weather);
      const theta =
        0.012 +
        breath *
          (0.047 * sin(1.86 * t + 0.6 * sin(weather) + phase) +
            0.018 * sin(t * 2.51 + y * 0.0056 - x * 0.0031 - 0.68));
      const lag = 0.105 * sin(2.51 * t + phase - 1.14) + 0.048 * sin(3.5 * t + phase + 0.2) - theta * 0.75;
      const fire =
        0.86 +
        0.08 * sin(3.7 * t + phase) +
        0.048 * cos(6.1 * t + 1.4 * phase) +
        0.032 * sin(10.3 * t + 0.43 * phase);
      g.rotate(theta);
      softLight(g, 0, 64, 78, 74, 0.47 * fire, '255,201,93');
      stroke(g, tether, '#321c14', 2.3);
      string(g, 0, 1, '#5e2d13', 4.2);
      string(g, 0, 1, '#e2af58', 3);
      string(g, 0, 17, '#972713', 2.8);
      // The housing is a single detailed painting with a true alpha channel.
      g.drawImage(lampImage, -34, 21, 68, 86.39);
      g.globalCompositeOperation = 'screen';
      softLight(g, 0, 67, 22.5, 23.5, 0.35 + 0.29 * (fire - 0.8) + 0.08 * sin(4.1 * t + phase), '255,190,74');
      g.globalCompositeOperation = 'source-over';
      g.translate(0, 104);
      g.rotate(lag);
      stroke(g, knot, '#56261d', 2.5);
      stroke(g, knot, '#c44322', 1.4);
      g.translate(0, 19);
      g.rotate(0.11 * sin(t * 2.51 + phase - 1.72) + 0.055 * cos(4 * t + phase));
      g.translate(0, -19);
      g.fillStyle = '#b23018';
      g.fill(tail);
      stroke(g, tail, '#6a220e', 0.82);
      stroke(g, threads, '#ef7536', 0.87);
      string(g, 0, 18, '#632f18', 3.35);
      string(g, 0, 18, '#ffcd77', 2.6);
      string(g, -1, 17, '#ffedcb', 0.92);
    });
    unit.density = 2;
    unit.kind = 'lamp';
  }
  lamps.forEach(lantern);

  // Preserve the stone shore and the tips of the reflected plum. Vary the
  // displacement through depth rather than moving the bank and water together.
  const pondShape = new Path2D(
    'M437 508Q469 496 488 494L542 492L552 498L588 501L632 502L703 500L702 510L687 521L654 530L628 536L608 550L584 572L547 574L521 570L502 555L488 540L463 522Z',
  );
  const pond = localRegion(430, 485, 285, 100, (g, t) => {
    if (!painting.naturalWidth) return;
    g.translate(-430, -485);
    g.clip(pondShape);
    const step = spare ? 2.5 : 1.33;
    for (let y = 489; y < 576; y += step) {
      const depth = (y - 490) / 87;
      const envelope = smooth(depth / 0.24) * smooth((1 - depth) / 0.24);
      const wave = sin((y - 489) * 0.52 - 2.22 * t),
        ripple = sin(0.96 * y + 2.83 * t + 0.6 * sin(t * 1.56));
      const side = (1.97 * wave + 1.12 * ripple + 0.84 * cos(y * 0.16 - 1.45 * t)) * envelope;
      const rise = (1.36 * cos(y * 0.34 - 1.84 * t) + 0.63 * sin(y * 0.89 - 2.8 * t)) * envelope;
      g.drawImage(painting, 431 + side, y + rise, 278, step + 0.44, 431, y, 278, step + 0.44);
    }
    // Metallic pigment breaks into short, irregular horizontal strokes.
    for (let i = 0; i < (spare ? 15 : 37); i++) {
      const d = fraction(i * 0.7223 + t * (0.09 + 0.018 * (i % 3))),
        left = 479 + ((i * 53) % 161);
      const x = left + 3.7 * sin(t * 1.2 + i),
        y = 492 + 83 * d;
      const warm = x < 582;
      const a = sin(PI * d) ** 2 * (0.55 + 0.43 * cos(t * 2.99 + 5 * i));
      g.globalAlpha = a * (warm ? 0.84 : 0.51);
      g.fillStyle = warm ? (i % 4 ? '#ffc26f' : '#533622') : '#a1c1d2';
      const len = (5 + (i % 10)) * (1 + 0.34 * cos(t * 2.7 + i));
      g.beginPath();
      g.moveTo(x - len * 0.45, y);
      g.quadraticCurveTo(x, y - 0.75, x + len * 0.55, y - 0.16);
      g.quadraticCurveTo(x + 0.5, y + 1.51, x - len * 0.45, y);
      g.fill();
    }
  });
  pond.kind = 'pond';

  function warmth(x, y, w, h, alpha, phase) {
    const group = localRegion(x, y, w, h, (g, t) => {
      const glow = alpha * (0.68 + 0.23 * sin(t * 1.54 + phase) + 0.08 * cos(t * 3.5 + phase));
      softLight(g, w / 2, h / 2, w * 0.5, h * 0.5, glow, '255,194,97');
    });
    group.kind = 'lamplight';
    group.density = 0.6;
  }
  warmth(358, 327, 205, 136, 0.22, 0.8);
  warmth(-52, 949, 186, 277, 0.21, 2.7);
  warmth(588, 1068, 188, 245, 0.206, 3.9);
  warmth(384, 424, 151, 79, 0.25, 1.73);
  // The bridge is still. Refract only the exposed facets of the pond on
  // either side. The little paving returns and pine needles are outside these masks.
  function reflection(x, y, w, h, outline, phase) {
    const clip = new Path2D(outline);
    localRegion(x, y, w, h, (g, t) => {
      if (!painting.naturalWidth) return;
      g.translate(-x, -y);
      g.clip(clip);
      const rows = spare ? 2.75 : 1.5;
      for (let r = 0; r < h; r += rows) {
        const v = y + r;
        const s = sin(0.49 * v - 2.28 * t + phase) + 0.54 * cos(v * 0.8 + 2.76 * t);
        const side = 2.4 * s + 1.07 * cos(0.22 * v - 1.4 * t + phase);
        const lift = 0.98 * cos(0.27 * v - 1.8 * t + phase) + 0.59 * sin(v * 0.8 + 2.8 * t);
        g.drawImage(painting, x + side, v + lift, w, rows + 0.5, x, v, w, rows + 0.5);
      }
      for (let i = 0; i < (spare ? 14 : 29); i++) {
        const v = fraction(i * 0.658 + t * (0.084 + (i % 4) * 0.01));
        const u = x + w * fraction(i * 0.3327 + phase * 0.1) + 4 * sin(i + 2 * t);
        g.globalAlpha = (0.27 + 0.2 * cos(t * 2.8 + i * 2.77)) * sin(v * PI);
        g.fillStyle = i % 4 ? '#ffd486' : '#d7eaf8';
        g.fillRect(u, y + v * h, 4 + (i % 7) * 2 + 2.3 * cos(t * 2 + i), 1.07);
      }
    }).kind = 'pond';
  }
  reflection(
    386,
    1372,
    309,
    214,
    'M387 1510L607 1381L607 1444L682 1461L676 1479Q568 1465 531 1582L483 1576Z',
    0.93,
  );
  reflection(142, 1388, 160, 107, 'M144 1450L164 1430L209 1415L275 1393L287 1403L174 1479L145 1470Z', 0.7);
  reflection(160, 1587, 208, 136, 'M166 1592L359 1708L303 1722L267 1687L165 1638Z', 1.46);
  reflection(
    350,
    1822,
    354,
    260,
    'M352 1942L508 1832L569 1845L651 1861L649 1897L691 1893L693 1950L619 1991L603 2054L512 1984Z',
    0.18,
  );
  warmth(592, 1654, 84, 96, 0.24, 1.5);

  // A pair of dry, narrow veils crosses the moon. The surrounding sky remains ink.
  const skywash = localRegion(220, 14, 504, 202, (g, t) => {
    const wash = (u, k) => {
      const x = 115 + 335 * (1 - u),
        y = 91 + k * 24 + sin(u * 5 + k * 2) * 7;
      g.save();
      g.translate(x, y);
      g.rotate(-0.073);
      g.globalAlpha = smooth(u / 0.24) * smooth((1 - u) / 0.25);
      for (let i = 0; i < 9; i++) {
        const xx = (i - 4) * 24,
          yy = 6 * sin(i * 1.45 + 0.2 * sin(t * 0.46)) + i * 0.6;
        softLight(g, xx, yy, 46 + 23 * sin(i * 1.2), 5 + 5 * (1 + cos(i)), 0.094, '196,210,217');
      }
      g.restore();
    };
    wash(fraction(0.237 + t / 46), 0);
    wash(fraction(0.567 + t / 61), 1);
    softLight(g, 375, 92, 90, 87, 0.087 + 0.031 * sin(0.68 * t), '255,222,162');
  });
  skywash.kind = 'sky';
  skywash.density = 0.6;

  // Three depths of oblique white flecks. Each snowflake follows a continuous
  // path in scroll space. It may pass between local canvases without restarting.
  const dust = seed(4271);
  const drop = height + 66;
  const flakes = Array.from({ length: Math.round(((spare ? 222 : 398) * drop) / 2238) }, (_, i) => {
    const z = (i % 11 === 0 ? 0.88 : i % 3 === 0 ? 0.56 : 0.19) + dust() * 0.16;
    return {
      x: dust() * 820,
      y: dust() * drop,
      phase: dust() * TAU,
      speed: 15 + z * 33 + dust() * 14,
      r: 0.57 + 1.87 * z * z + dust() * 0.44,
      alpha: 0.46 + z * 0.32 + dust() * 0.21,
      z,
    };
  });
  for (let top = 0; top < height; top += 362) {
    const tileHeight = Math.min(height - top, 362);
    const snow = localRegion(0, top, 724, tileHeight, (g, t) => {
      g.fillStyle = '#fffdf3';
      g.strokeStyle = 'rgba(87,115,150,.28)';
      g.lineWidth = 0.62;
      const wind = 7 * sin(t * 0.74) + 5.6 * sin(t * 0.38);
      for (const f of flakes) {
        const y = ((f.y + f.speed * t) % drop) - 30 - top;
        if (y < -4 || y > tileHeight + 4) continue;
        const n = f.phase + 0.012 * (y + top);
        const tilt = sin(t * 1.31 + n);
        const x =
          ((f.x + 820 * 1000 - t * (5 + 7 * f.z) + f.z * wind + 9 * sin(t * 0.93 + n * 0.7) + tilt * 3) %
            820) -
          48;
        if (x < -3 || x > 727) continue;
        g.globalAlpha = f.alpha * (0.86 + 0.14 * sin(t * 2.4 + f.phase));
        g.beginPath();
        g.ellipse(x, y, f.r * (0.87 + 0.13 * cos(n + t)), f.r * 1.18, 0.43 + tilt * 0.32, 0, TAU);
        if (f.z > 0.7) g.stroke();
        g.fill();
      }
    });
    snow.kind = 'snow';
    snow.density = spare ? 0.7 : 1;
  }
  // Several petals loosen independently at the ends of the flowering wood.
  // They show a darker underside on turning and settle into the snow.
  function drift(top, h, petals) {
    const group = localRegion(0, top, 724, h, (g, t) => {
      for (const [x, y, dx, dy, duration, phase, size] of petals) {
        const f = fraction(t / duration + phase);
        const side = sin(f * PI);
        const u = x + dx * (0.22 * f + 0.78 * smooth(f)) + side * 17 * sin(10 * f + phase);
        const v = y - top + dy * (0.22 * f + 0.78 * f ** 1.13) + 5 * sin(15 * f) * side;
        const turn = cos(f * 10.2 + phase);
        g.globalAlpha = 0.91 * smooth(f / 0.08) * smooth((1 - f) / 0.16);
        g.save();
        g.translate(u, v);
        g.rotate(f * 6.1 + sin(f * 12 + phase));
        g.scale(size * (0.42 + 0.65 * Math.abs(turn)), size);
        g.fillStyle = turn > 0 ? '#bb362b' : '#933022';
        g.beginPath();
        g.moveTo(0, 3.3);
        g.bezierCurveTo(-2.3, 0.7, -4.2, -3.4, -0.6, -3.2);
        g.quadraticCurveTo(2, -4, 2.8, -1.7);
        g.quadraticCurveTo(3.3, 1.4, 0, 3.3);
        g.fill();
        g.fillStyle = '#ea8b70';
        g.beginPath();
        g.moveTo(-2, -0.5);
        g.quadraticCurveTo(-2.5, -4, 1, -2.5);
        g.lineTo(1, -1.7);
        g.quadraticCurveTo(-1, -2.9, -2, -0.5);
        g.fill();
        g.restore();
      }
    });
    group.kind = 'petals';
  }
  drift(2311, 471, [
    [419, 2426, -84, 157, 11.4, 0.15, 0.96],
    [559, 2527, -126, 134, 13.3, 0.6, 1.16],
    [498, 2368, -89, 76, 8.8, 0.89, 0.76],
    [363, 2463, -152, 262, 14.5, 0.43, 1.05],
  ]);
  drift(2641, 397, [
    [385, 2732, -83, 180, 12.6, 0.2, 1.19],
    [237, 2803, -100, 107, 9.6, 0.72, 1.02],
    [530, 2666, -136, 266, 16.4, 0.59, 1.1],
  ]);
  drift(224, 264, [
    [546, 283, -80, 171, 10.3, 0.38, 0.62],
    [469, 326, -53, 139, 11, 0.83, 0.55],
    [630, 300, -88, 162, 13.6, 0.22, 0.71],
  ]);
  return still => {
    lanterns.style.visibility = still || !lampImage.naturalWidth ? 'visible' : 'hidden';
  };
}
