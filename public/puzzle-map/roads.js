// One still composition for the browser, the native WebView and reduced motion.
// All registration uses the same coordinate system as the painted trail.
const paper = document.getElementById('scroll');
const coords = scene.stops;
const limited = matchMedia('(prefers-reduced-motion:reduce)');
const width = paper.viewBox.baseVal.width,
  height = paper.viewBox.baseVal.height;
const { number, title, poem, seal, arrival } = scene;
let progress = 0;
const ink = number + '-ink.webp';
const badge = ['jade', 'red', 'flax'];
const texture = [0, 1, number + '-standard.webp'];
const silkSheet = 'silks.webp';

function inscription(part, x, y, size) {
  const [left, top, w, h] = [
    [0, 0, 122, 320],
    [131, 0, 81, 201],
    [132, 211, 58, 90],
  ][part];
  return `<svg x="${x}" y="${y}" viewBox="${left} ${top} ${w} ${h}" width="${size * w}" height="${size * h}">
    <image width="220" height="320" href="${ink}"/>
  </svg>`;
}
const patterns = [
  // Cloud collar, stepped lozenge and linked blossoms in the side mounts.
  '<path d="M-44 0Q-33 -10 -20 -7C-28 -22 -4 -24 0 -14C6 -32 27 -20 23 -11C34 -17 43 -2 34 -1L55 4Q32 9 21 5T2 8Q-8 12 -30 4L-61 2ZM-42 -1L-12 0C-17 -15 1 -15 1 -4Q7 -14 18 -7T43 3M-27 9Q-2 22 14 12L38 10M11 -11Q23 -13 21 -6"/>',
  '<path d="M-52 0L-28 -13H-19L0 -26L19 -13H28L52 0L28 13H19L0 26L-19 13H-28ZM-40 0L-23 -9H-16L0 -19L16 -9H23L40 0L23 9H16L0 19L-16 9H-23ZM-25 0L0 -12L25 0L0 12ZM-9 0L0 -5L9 0L0 5Z"/>',
  Array.from(
    { length: 5 },
    (_, i) =>
      `<path transform="rotate(${72 * i})" d="M0 -4C-18 -15 -8 -24 0 -20C8 -24 18 -15 0 -4L0 -11M0 -23Q1 -30 7 -32M0 -23Q-1 -30 -7 -32"/>`,
  ).join('') + '<circle r="4"/>',
  // Pierced lamp frame, interlaced cord, and stepped parapet.
  '<path d="M-5 -26H5V-21L15 -15L18 -5V6L13 15L5 19H-5L-13 15L-18 6V-5L-15 -15L-5 -21ZM-7 -21H7M-6 19H6M-5 -21L-8 -13V12L-5 19M5 -21L8 -13V12L5 19M-17 -10H17M-17 8H17M0 19V33M0 28L-2 33H2ZM0 -7L6 -1L0 5L-6 -1Z"/>',
  '<path d="M0 23L-21 2Q-30 -8 -21 -12L0 9L21 -12Q30 -8 21 2ZM0 -23L-21 -2Q-30 8 -21 12L0 -9L21 12Q30 8 21 -2ZM0 -34V-23M0 23V34M-39 0H-23M23 0H39"/>',
  '<path d="M-44 -6V-18H-19V-6H-32V-12H-26M-44 0H-13V-18H13V0H44M-38 0V12H-7V-12H7V12H38V0M-13 6H-32M13 6H32M44 -6V-18H19V-6H32V-12H26M-13 18H13"/>',
];
document.getElementById('mat').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">
  <defs><pattern id="weave" width="214" height="158" patternUnits="userSpaceOnUse">
    <g id="brocade" stroke="currentColor" fill="none" stroke-width="1.1" transform="translate(58 38)">${scene.brocade ?? patterns[number - 4]}</g>
    <use href="#brocade" transform="translate(99 79)"/>
  </pattern></defs><rect width="100%" height="100%" fill="url(#weave)"/></svg>`;
document.getElementById('slip').innerHTML = `<svg viewBox="0 0 151 350">${inscription(0, 14, 15, 1)}</svg>`;
document.getElementById('poem').innerHTML = `<svg viewBox="0 0 119 244">${inscription(1, 19, 21, 1)}</svg>`;
// The same patch of embroidered silk is used for both
// the stationary vector standard and the free-hanging animated panel.
function clothPanel(id, i) {
  const tile = texture[i];
  const separate = typeof tile === 'string';
  return `<g id="${id}Cloth">
    <svg x="-28" y="-4" width="56" height="84" viewBox="${separate ? 0 : tile * 56} 0 56 84">
      <image href="${separate ? tile : silkSheet}" width="${separate ? 56 : 168}" height="84"/>
    </svg></g>`;
}
function trail(bend, i) {
  const [x, y] = coords[i],
    [u, v] = coords[i + 1] || arrival;
  const d = `M${x} ${y} ${bend} ${u} ${v}`;
  // Below the walking caravan the painter has already pressed tracks into
  // the sand. Above it, pick them up again between the little ridges.
  let strokes = '';
  if (scene.thread) strokes = scene.thread(d, i);
  else if (number === 5) {
    if (i >= 7)
      strokes = `<path d="${d}" stroke="#8a401b" stroke-width="2.7" stroke-dasharray="2 11 1.2 12 1 13" opacity=".74"/>
      <path d="${d}" transform="translate(1.8 2)" stroke="#873913" stroke-width="2" stroke-dasharray="1 12 1.7 11 2 12" opacity=".65"/>`;
  } else {
    strokes = `<path d="${d}" stroke="#90501a" stroke-width="2" stroke-opacity=".54"/>
      <path d="${d}" transform="translate(.2 -.65)" stroke="#f5c36a" stroke-width="1.6" stroke-dasharray="19 3 21 2 36 1 9 1"/>
      <path d="${d}" transform="translate(1.4 2.25)" stroke="#b07532" stroke-width=".95" stroke-dasharray=".5 12 4 5 1 3 .7 9" opacity=".85"/>`;
  }
  return `<g id="leg${i + 1}" class="leg">${strokes}</g>`;
}
function foot([x, y], i) {
  const stone = number === 4,
    tint = number === 9 ? '#535061' : stone ? '#705338' : number === 5 ? '#934620' : '#775029';
  return `<g transform="translate(${x} ${y}) rotate(${[-2, 2, 4, -1][i % 4]})">
    <ellipse rx="42" ry="8" fill="url(#shade)"/>
    <path d="M-31 2L-20 2M-18 3L4 4L28 1M-33 0L-15 -2M-11 -2L27 -1M-8 6H13" stroke="${tint}" stroke-width="1.2" opacity=".72"/>
    <path d="M-26 1L20 2M-16 5L5 5M7 0H37M-38 -1L-19 -2" stroke="${number === 9 ? '#fffdf8' : '#ffdb90'}"/>
    <path d="M-9 1L-8 -2H8L9 1L5 3H-6Z" fill="url(#brass)" stroke="#623a1d" stroke-width=".9"/>
    <ellipse rx="4.3" ry="1.5" fill="#452b1d"/>
  </g>`;
}

// Discontinuous chisel marks describe steps up the pavilion bank.
// Leave the near tree trunks and peach blossoms untouched.
function stairFlight(x, y, end, top, count) {
  return Array.from({ length: count }, (_, i) => {
    const step = (end - x) / count,
      rise = (top - y) / count;
    const a = x + i * step,
      b = y + i * rise,
      s = step + 0.4,
      h = rise - 0.3;
    const w = 8 + (b - 302) * 0.045 + Math.sin(i * 3);
    return `<g transform="translate(${a} ${b})">
      <path d="M${-w} .8l${2 * w} -.5 l${s} ${h}h${-2 * w}Z" stroke="#65503a" stroke-width=".47"
        fill="${['#f4dfba', '#e7cdaa', '#f8e5c1', '#e4ccab'][i % 4]}"/>
      <path d="M${-w + 3} .3l${1.2 * w} -.6m1 -1l${0.42 * w} .1" stroke="#78654b" stroke-width=".8"/>
     </g>`;
  }).join('');
}
const hillside =
  number !== 6
    ? ''
    : `<g opacity=".86" stroke-linecap="butt">
  <path d="M360 407Q382 402 397 394L412 397L387 411Z" fill="#f9dfb9"/>
  ${stairFlight(399, 400, 426, 383, 7)}
  ${stairFlight(449, 371, 491, 342, 13)}
  ${stairFlight(520, 322, 558, 301, 10)}
</g>`;
const landing =
  scene.landing ??
  (number !== 6
    ? ''
    : `<g id="ferry">
   <image href="6-ferry.webp" x="190" y="2854" width="245" height="81.667"/>
   <image href="6-ferry.webp" x="190" y="2854" width="245" height="81.667"
     opacity=".22" transform="translate(0 2921) scale(1 -.73) translate(0 -2921)"/>
   <path d="M161 2924Q202 2920 234 2924L382 2923L433 2920M186 2934L404 2936M240 2946L352 2945"
     stroke="#a18d69" fill="none" opacity=".8"/>
</g>`);
const [ax, ay] = arrival;
const arrivalLight =
  number === 6
    ? '<path d="M546 278H560V296H546ZM573 278H586V296H573ZM598 277H610V295H598Z"/>'
    : number === 5
      ? '<path d="M209 353V341Q216 324 222 341V353Z"/>'
      : '<path d="M536 351V322Q546 296 557 322V351Z"/>';
paper.innerHTML = `<defs>
  <image id="scholar" width="64" height="64" href="1-16.webp" preserveAspectRatio="xMidYMid slice"/>
  <radialGradient id="candle"><stop stop-color="#fff8ae"/><stop offset=".32" stop-color="#ffda7d" stop-opacity=".87"/>
    <stop offset="1" stop-color="#e47812" stop-opacity="0"/></radialGradient>
  <radialGradient id="paper"><stop stop-color="var(--paper)" stop-opacity=".83"/>
    <stop offset="1" stop-color="var(--paper)" stop-opacity="0"/></radialGradient>
  ${badge.map(clothPanel).join('')}

<linearGradient id="brass" x1="0" y1="0" x2=".95" y2=".8">
 <stop stop-color="#825022"/><stop offset=".22" stop-color="#ecbf6d"/><stop offset=".42" stop-color="#fff4bb"/><stop offset=".57" stop-color="#b7803b"/><stop offset=".76" stop-color="#ffe39b"/><stop offset="1" stop-color="#805329"/>
</linearGradient>
<radialGradient id="shade">
 <stop stop-color="#37291c" stop-opacity=".45"/><stop offset=".48" stop-color="#524334" stop-opacity=".17"/><stop offset="1" stop-color="#716048" stop-opacity="0"/>
</radialGradient>
<clipPath id="profile"><circle r="32"/></clipPath>
<g id="guest">
 <ellipse rx="52" ry="52" fill="url(#shade)"/>
 <circle r="38" fill="#342a1e"/>
 <circle r="36.6" fill="url(#brass)"/>
 <circle r="34.2" fill="#29372e"/>
 <g clip-path="url(#profile)"><use href="#scholar" x="-32" y="-32" /></g>
 <circle r="32" fill="none" stroke="url(#brass)" stroke-width="1"/>
 <path d="M-2 38Q0 44 -3 45Q-9 48 -6 42Q-4 39 0 43Q5 50 7 44Q7 39 3 41L-2 47L2 52L0 55L-3 51L3 47L-1 41" fill="none" stroke="#a52c14" stroke-width="1.7"/>
 <path d="M0 51Q-2 53 -3 69L0 67L1 71L3 68Q3 54 0 51" fill="#b72b13"/>
 <circle cy="55" r="3" fill="url(#brass)"/>
</g>
<linearGradient id="shaft"><stop stop-color="#493025"/><stop offset=".28" stop-color="#ad8055"/><stop offset=".56" stop-color="#664323"/><stop offset="1" stop-color="#382117"/></linearGradient>
 <g id="staff">
  <path d="M-2.05 0L-2 -96H2L2.05 0L0 1Z" fill="url(#shaft)" stroke="#442d1a" stroke-width=".65"/>
  <path d="M-2.4 -11H2.4V-8H-2.4ZM-2.4 -5H2.4V-3H-2.4" fill="url(#brass)"/>
  <path d="M0 -118Q1 -114 4 -109C7 -103 4 -101 1 -99H-1Q-8 -103 -4 -109Z" stroke="#553517" stroke-width="1.3" fill="url(#brass)" stroke-linejoin="round"/>
  <path d="M0 -115L0 -101L-3.2 -105Z" fill="#fff2c1"/>
  <path d="M0 -112L3.6 -105L0 -101Z" fill="#81502b"/>
  <path d="M-3 -100H3V-96H-3Z" fill="url(#brass)" stroke="#50301c" stroke-width=".72"/>
  <path d="M-31 -98L-25 -96.5H25L31 -98Q31 -92 25 -92.5H-25Q-30 -92 -31 -98Z" fill="url(#brass)" stroke="#543418" stroke-width="1"/>
  <path d="M-26 -95H26" fill="none" stroke="#ffe2a1" stroke-width=".95"/>
  <path d="M-26 -97V-92M26 -97V-92" stroke="#654221" stroke-width="1.5"/>

 </g>

</defs>
${landing}
<g id="words" aria-hidden="true">
  <ellipse cx="${title[0] + 60 * title[2]}" cy="${title[1] + 182 * title[2]}" rx="119" ry="184" fill="url(#paper)"/>
  ${inscription(0, ...title)}
  ${scene.shadePoem ? `<ellipse cx="${poem[0] + 39}" cy="${poem[1] + 67}" rx="125" ry="174" fill="url(#paper)"/>` : ''}
  ${scene.shadePoem ? `<ellipse cx="${poem[0] + 39}" cy="${poem[1] + 29}" rx="80" ry="92" fill="url(#paper)"/>` : ''}
  ${inscription(1, ...poem)}
</g>
<g id="course" stroke-linecap="round" fill="none">${hillside}${scene.path.map(trail).join('')}</g>
<g id="feet" fill="none">${coords.map(scene.foot ?? foot).join('')}</g>
<g id="summit">
  ${
    scene.finish ??
    `<ellipse cx="${ax}" cy="${ay - 15}" rx="71" ry="46" fill="url(#candle)" opacity=".72"/>
  <g fill="#fff8a8">${arrivalLight}</g>`
  }
  ${inscription(2, ...seal, 0.76)}
</g>
<g id="stops"></g>
<g id="who"></g>`;

if (scene.decorate) paper.querySelectorAll('.leg').forEach(scene.decorate);

// Tiny blossom fragments sit along the dry path on the southern scroll.
if (number === 6)
  for (const [i, leg] of [...paper.querySelectorAll('.leg')].entries()) {
    const path = leg.firstElementChild,
      len = path.getTotalLength();
    for (let l = 27 + (i % 3) * 11; l < len - 15; l += 39 + 12 * Math.sin(l)) {
      const p = path.getPointAtLength(l);
      const sprig = document.createElementNS(paper.namespaceURI, 'path');
      sprig.setAttribute(
        'transform',
        `translate(${p.x + 5 * Math.cos(l)} ${p.y + 3 * Math.sin(l)}) rotate(${l * 13})`,
      );
      sprig.setAttribute('d', 'M0 0Q-7 -2 -3 -5Q2 -6 0 0M4 2Q7 -3 10 0Q8 4 4 2');
      sprig.setAttribute('fill', '#d37268');
      leg.append(sprig);
    }
  }
