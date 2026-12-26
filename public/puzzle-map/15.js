// Stay on the crown of the dividing dike. The last landing faces the
// oncoming current. Both runs of water bend away below it.
const scene = {
  number: 15,
  name: '岷江分水',
  theme: '雙車錯',
  title: [29, 112, 0.81],
  poem: [82, 2730, 1.03],
  seal: [164, 187],
  arrival: [345, 372],
  arrivalFocus: 350,
  slipAt: 211,
  breeze: 0.91,
  pressure: bankWind,
  brocade: `<path d="M-48 15Q-32 8 -25 -6C-16 -28 16 -28 16 -11Q16 1 4 -1Q-6 -4 1 -11Q5 -14 8 -11M-39 18Q-25 11 -21 1T-8 -13M-27 21Q-7 5 0 7Q15 12 23 0Q29 -9 42 -5M-12 22Q2 9 13 14Q28 15 33 4Q39 -2 46 0M-2 26Q4 19 16 22T39 10Q43 5 50 7M-42 -5q12 -22 32 -22M-32 -20l-6 -2"/>`,
  finish: `<g id="divide" stroke-linecap="round" fill="none">
    <path d="M242 379Q264 380 290 361Q310 333 330 346M302 364Q311 347 335 352Q356 333 373 357Q389 372 420 375M363 361Q380 374 414 387L442 392M300 378Q276 400 255 400" stroke="#f8efd5" stroke-width="2.8"/>
    <path d="M296 345l-6 -3m19 -8l-4 -5m23 7l-1 -5m25 9l4 -6m19 6l7 -6m-1 17l6 -1m-109 30l-11 6" stroke="#f9f5db" stroke-width="3.8"/>
  </g>`,
  stops: [
    [385, 2935, 116],
    [259, 2751, 113],
    [349, 2566, -119],
    [197, 2386, 118],
    [341, 2193, -114],
    [443, 2025, 112],
    [316, 1854, -112],
    [239, 1692, 106],
    [325, 1524, -106],
    [420, 1353, -108],
    [328, 1189, 102],
    [260, 1018, 111],
    [389, 829, -106],
    [284, 664, -108],
    [317, 515, -119, 52],
  ],
  path: [
    'C389 2865 260 2850',
    'C229 2646 351 2669',
    'C363 2459 215 2489',
    'C162 2293 298 2273',
    'C387 2116 486 2120',
    'C451 1940 343 1946',
    'C287 1778 217 1766',
    'C230 1624 282 1592',
    'C385 1441 403 1438',
    'C438 1273 383 1243',
    'C280 1139 226 1081',
    'C287 928 380 928',
    'C403 743 351 719',
    'Q214 612',
    'Q361 432',
  ],
  thread: d =>
    `<path d="${d}" stroke="#7f472a" stroke-width="2" stroke-dasharray="2 7 9 5 1 4" opacity=".91"/>`,
  decorate(leg, i) {
    const track = leg.firstElementChild;
    const limit = track.getTotalLength();
    // Two ranks of pale cobbles, a little closer at the narrow head.
    for (let l = 14; l < limit - 10; l += 13 + (l % 3)) {
      const p = track.getPointAtLength(l),
        q = track.getPointAtLength(l + 1);
      const a = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
      const c = document.createElementNS(paper.namespaceURI, 'path');
      c.setAttribute('d', 'M-5 -5Q-3 -9 4 -7L5 -4Q1 -2 -5 -5M3 4L10 3L12 6Q9 9 3 7Z');
      c.setAttribute(
        'transform',
        `translate(${p.x} ${p.y}) rotate(${a + 6 * Math.sin(l)}) scale(${1 - i * 0.025})`,
      );
      c.setAttribute('fill', l % 3 < 1 ? '#f7dfb3' : '#9a6740');
      c.setAttribute('stroke', '#79472c');
      c.setAttribute('stroke-width', '1.3');
      leg.append(c);
    }
  },
  foot: ([x, y]) => `<g transform="translate(${x} ${y})">
    <path d="M-31 2L-11 -6L13 -5L36 1L20 8L-21 8Z" fill="#774325" opacity=".55"/>
    <path d="M-23 0L-18 -7L14 -6L22 2L15 6L-14 6Z" fill="#a7773c" stroke="#664329" stroke-width="1.5"/>
    <path d="M-22 0L-12 -4L17 -3L20 1L-14 2ZM-32 4L-24 4M26 5L35 3" stroke="#faeac5" stroke-width="1.8" fill="#e6bb73"/>
  </g>`,
};

// Each line follows the brushwork of one reach of the river. The first
// three converge. From the point on, the two banks have independent eddies.
// [half-width, speed in picture units per second, centre line]
const reaches = [
  [22, 46, 'M480 134C594 173 237 200 266 291Q270 307 341 351'],
  [20, 57, 'M574 184C445 212 257 267 340 358'],
  [14, 74, 'M514 299Q363 270 344 355'],
  [11, 94, 'M226 316Q302 324 339 354Q317 379 271 391'],
  [11, 102, 'M330 352Q310 403 217 421Q136 413 100 460'],
  [19, 77, 'M316 394C237 435 292 452 181 493Q92 547 22 534'],
  [23, 62, 'M243 479C97 554 81 590 128 647Q147 667 222 696'],
  [14, 77, 'M223 492C80 651 196 673 269 729Q295 755 252 810'],
  [10, 86, 'M17 644Q99 664 161 712Q183 748 57 747'],
  [21, 58, 'M137 744C349 752 278 848 132 866Q77 868 59 903'],
  [12, 105, 'M297 786C271 892 146 874 103 997L25 1045'],
  [20, 69, 'M176 924C111 1017 21 993 34 1067Q39 1090 97 1105'],
  [14, 80, 'M137 976C70 1116 162 1128 199 1182Q281 1237 202 1304'],
  [11, 94, 'M3 1130C106 1101 217 1218 111 1231L43 1238'],
  [17, 79, 'M223 1261Q148 1309 91 1361Q59 1397 1 1388'],
  [9, 103, 'M211 1353C113 1398 135 1457 -2 1476'],
  [15, 71, 'M135 1463C110 1553 13 1563 23 1668Q27 1691 0 1706'],
  [10, 90, 'M67 1658C98 1720 7 1710 12 1786Q16 1826 63 1817'],
  [9, 87, 'M99 1771C56 1856 -31 1822 7 1928'],
  [7, 64, 'M58 2197Q7 2226 26 2262T2 2371'],
  [9, 109, 'M343 349C397 355 476 422 524 410'],
  [17, 86, 'M349 344C372 392 458 393 493 454Q526 493 402 545'],
  [18, 65, 'M390 434C482 504 332 543 354 621Q371 656 417 672'],
  [22, 55, 'M426 551Q580 489 562 463Q540 430 485 434'],
  [20, 69, 'M553 552C409 619 586 660 617 694Q660 730 536 739'],
  [24, 54, 'M414 606C440 712 621 657 511 766Q474 808 571 815'],
  [14, 82, 'M493 748C613 831 719 748 684 817Q670 849 556 873'],
  [25, 72, 'M557 827C596 913 344 925 382 1061Q387 1092 458 1119'],
  [19, 60, 'M628 906C611 981 357 926 437 1052Q454 1078 522 1091'],
  [16, 78, 'M591 993C394 1103 599 1071 716 1143'],
  [24, 61, 'M380 1044C442 1182 674 1118 711 1257'],
  [20, 78, 'M499 1162C751 1323 478 1346 535 1441Q550 1472 622 1493'],
  [15, 73, 'M699 1364Q610 1334 602 1408T719 1494'],
  [14, 85, 'M537 1351C517 1421 440 1484 618 1535L754 1588'],
  [16, 72, 'M525 1536C557 1605 703 1573 734 1661'],
  [12, 95, 'M658 1612C669 1643 520 1644 597 1678Q631 1689 725 1727'],
  [15, 71, 'M554 1676Q710 1722 744 1835'],
  [12, 82, 'M642 1822Q735 1902 718 1956'],
  [8, 57, 'M729 2848Q624 2895 693 2923Q733 2950 679 2968L657 2972Q648 2982 729 3024'],
];

// Measure arc length once. Carry a fine brush along the tangent at
// changing speeds, bending the two edges about the local normal. Short
// reaches can leave the viewport independently of the rest of the river.
function current([radius, speed, d], index) {
  const path = document.createElementNS(paper.namespaceURI, 'path');
  path.setAttribute('d', d);
  const length = path.getTotalLength();
  const n = Math.ceil(length / 5);
  const points = Array.from({ length: n + 1 }, (_, i) => path.getPointAtLength((length * i) / n));
  const xs = points.map(p => p.x),
    ys = points.map(p => p.y);
  const pad = radius + 6;
  const x = Math.max(0, Math.floor(Math.min(...xs) - pad));
  const y = Math.max(0, Math.floor(Math.min(...ys) - pad));
  const w = Math.min(724, Math.ceil(Math.max(...xs) + pad)) - x;
  const h = Math.min(height, Math.ceil(Math.max(...ys) + pad)) - y;
  const foaming = speed > 79;
  const count = Math.ceil(length / (spare ? 32 : 19));
  const threads = Array.from({ length: count }, (_, i) => {
    const seed = 13.11 * index + i * 37.17;
    const f = noise(seed);
    const ink = i % 5 === 0 ? '#28584f' : i % 2 ? '#fcf9de' : '#ffeec3';
    return {
      offset: (i + f) / count,
      tempo: (speed * (0.76 + noise(seed + 1) * 0.54)) / length,
      side: (noise(seed + 2) * 2 - 1) * radius,
      phase: f * TAU,
      size: (foaming ? 2.12 : 1.38) * (0.51 + noise(seed + 3) * 0.69),
      span: Math.min(0.29, ((foaming ? 18 : 28) * (0.48 + noise(seed + 5))) / length),
      strength: (foaming ? 0.82 : 0.62) * (0.67 + 0.33 * f),
      ink,
    };
  });
  const patch = region(x, y, w, h, (g, t) => {
    const divisions = spare ? 4 : 6;
    for (const s of threads) {
      const u = part(t * s.tempo + s.offset);
      const mid = u * n;
      const span = n * s.span * Math.min(0.5, u, 1 - u);
      const wave = t * 2.7 + s.phase;
      const cross = s.side + sin(wave) * 2.36;
      g.globalAlpha = s.strength * envelope(u);
      g.fillStyle = s.ink;
      g.beginPath();
      for (let side = -1; side <= 1; side += 2) {
        for (let k = 0; k <= divisions; k++) {
          const f = side * (1 - (2 * k) / divisions);
          const v = mid + f * span;
          const i = Math.min(n - 1, Math.floor(v));
          const a = points[i],
            b = points[i + 1];
          const dx = b.x - a.x,
            dy = b.y - a.y;
          const normal = ((cross + sin(3.2 * f + wave) + side * s.size * (1 - f * f)) * n) / length;
          g.lineTo(a.x + (v - i) * dx - normal * dy, a.y + (v - i) * dy + normal * dx);
        }
      }
      g.fill();
    }
  });
  patch.density = spare ? 0.85 : 1.18;
  patch.kind = 'current';
}

// Foam rolls on the upstream face of the stones. A small part of it
// breaks loose, briefly rises and falls into the outgoing current.
function whiteWater(x, y, r, direction) {
  const patch = region(x - r * 1.42, y - r * 0.79, r * 2.84, r * 1.39, (g, t) => {
    const phase = t + y * 0.029;
    const reach = r > 50;
    g.lineCap = 'round';
    for (let j = 0; j < (spare ? 5 : 9); j++) {
      const seed = noise(j + x);
      const u = part(phase * (reach ? 0.74 : 0.53) + j * 0.347);
      const a = (seed - 0.5) * r * 1.73;
      const b = y + (0.18 * sin(j * 1.86) + 0.26 * u - 0.16) * r;
      const start = x + a + u * r * 0.18 * direction;
      const extent = 0.31 * r * (0.5 + seed);
      g.globalAlpha = envelope(u) * 0.88;
      g.strokeStyle = j % 3 ? '#fffbed' : '#f9ecc6';
      g.lineWidth = (reach ? 2.85 : 2.12) * (0.51 + seed);
      g.beginPath();
      g.moveTo(start - extent, b + 2);
      g.quadraticCurveTo(start, b - r * (1 - u) * 0.18, start + extent * 0.28, b - 2);
      g.quadraticCurveTo(start + extent * 0.6, b - 7, start + extent, b + 1);
      g.stroke();
    }
    const count = reach ? 26 : 10;
    for (let j = 0; j < (spare ? count / 2 : count); j++) {
      const seed = noise(j + 42);
      const u = part(phase * (0.92 + seed * 0.64) + noise(j + 12));
      const dx = r * (noise(j + y) - 0.5) * 1.24;
      const py = y - r * (0.42 + seed * 0.21) * u * 4 * (1 - u) + u * r * 0.27;
      const px = x + dx + direction * u * r * (0.1 + seed * 0.43);
      g.globalAlpha = envelope(u) * 0.94;
      line(g, '#fffbdf', 1.3 + 1.46 * seed, px, py, direction * u * 3, 2.55 * (u - 0.5));
    }
  });
  patch.kind = 'foam';
}

// Fine stalks rise from the existing tussocks. Their stiff roots carry
// little movement. The narrow tips trail the gust along the bank.
function bankWind(t) {
  return -0.48 - 0.26 * sin(t * 1.12) - 0.17 * sin(t * 2.23 + 0.87);
}
function sedges(x, y, k) {
  const stems = Array.from({ length: spare ? 8 : 14 }, (_, i) => ({
    base: (noise(7 + i) - 0.5) * 31,
    dx: 21 + 54 * noise(i),
    dy: 42 + 51 * noise(i + 24),
    colour: ['#5a5c27', '#7c692c', '#a28733', '#676128'][i % 4],
    phase: noise(i + 6) * 4,
  }));
  region(x - 24 * k, y - 115 * k, 164 * k, 127 * k, (g, t) => {
    const delay = t - y * 0.00132;
    g.translate(x, y);
    g.scale(k, k);
    for (const { base, dx, dy, colour, phase } of stems) {
      const gust = -bankWind(delay + 0.12 * phase);
      const bend = 23 * (gust - 0.26) + 6 * sin(3.37 * delay + phase);
      const tx = base + dx + bend,
        ty = -dy + 0.75 * bend;
      const midX = base + (dx + bend) * 0.35;
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(base, 0);
      g.quadraticCurveTo(midX - 14, ty - 7, tx, ty);
      g.quadraticCurveTo(midX - 10, ty, base, 0);
      g.fill();
      g.beginPath();
      g.moveTo(base + 1, 0);
      g.quadraticCurveTo(midX - 11, ty - 4, tx - 2, ty + 0.29);
      g.lineWidth = 0.9;
      g.strokeStyle = '#efd37a';
      g.stroke();
    }
  }).kind = 'grass';
}

function installLandscape() {
  reaches.forEach(current);
  whiteWater(340, 353, 65, -1);
  whiteWater(219, 420, 42, -1);
  whiteWater(490, 397, 39, 1);
  whiteWater(127, 707, 36, 1);
  whiteWater(166, 834, 38, -1);
  whiteWater(73, 1127, 35, 1);
  whiteWater(105, 1227, 40, -1);
  whiteWater(112, 1430, 35, -1);
  whiteWater(615, 1644, 31, 1);
  sedges(211, 1538, 0.64);
  sedges(150, 1913, 0.78);
  sedges(488, 2060, 0.62);
  sedges(429, 2283, 1.06);
  sedges(377, 2530, 0.56);
  sedges(582, 2843, 0.96);
}
