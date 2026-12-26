// Offline preparation of the painted plates. Supply the unmodified master folder.
// At the join the second sheet repeats the first for at least 192 units.
// Place the transition inside the shared drawing, above the first new rock or twig.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const src = path.resolve(process.argv[2]);
const dest = path.resolve(__dirname, '../../../public/puzzle-map');
const width = 724,
  height = width * 4.2;
const raw = name => fs.readFileSync(path.join(src, name + '.png'));
const png = name => 'data:image/png;base64,' + raw(name).toString('base64');
const svg = (w, h, content, view = '0 0 ' + w + ' ' + h) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  w +
  '" height="' +
  h +
  '" viewBox="' +
  view +
  '">' +
  content +
  '</svg>';
const encode = async (image, name, quality = 95) => {
  const file = path.join(dest, name + '.webp');
  const output = await image.webp({ quality, alphaQuality: 100, effort: 5 }).toFile(file);
  console.log(name, output.width, output.height, output.size);
};
// The dark canal is uninterrupted behind the moving reflections. There
// is bare paving behind each separately suspended strand of the fish lamp.
function market() {
  const k = width / 1024;
  return `<defs>
    <clipPath id="river"><path d="M585 1391L634 1377L671 1355L724 1342V1541H580Z"/></clipPath>
    <clipPath id="ties"><path d="M20 236H90V363H20Z M115 283H154V400H115Z M183 342H230V432H183Z M262 294H293V365H262Z M404 162H437V244H404Z M440 197H506V266H440Z"/></clipPath>
  </defs>
  <image href="${png('canal')}" x="468" y="1290" width="256" height="320" preserveAspectRatio="none" clip-path="url(#river)"/>
  <g transform="translate(0 1954) scale(${k} ${(height - 1954) / 1536}) translate(486 354)">
    <image href="${png('pendants')}" width="538" height="465" clip-path="url(#ties)" preserveAspectRatio="none"/>
  </g>`;
}

// The thread glints are baked at half resolution. Flat green silk stays
// unlit. The renderer can project soft light onto the raised ridges with
// no readback, shaders or colour analysis on the phone.
async function silkRelief() {
  const w = width / 2;
  const base = sharp(path.join(dest, '8-1.webp')).resize(w).removeAlpha();
  const { data, info } = await base.clone().raw().toBuffer({ resolveWithObject: true });
  const soft = await base.clone().blur(1.15).raw().toBuffer();
  const weft = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const raised = data[i] - soft[i];
    const reflect = Math.max(0, Math.min(1, (data[i] - 67) / 138));
    const score = Math.min(1, Math.max(0, 0.39 + raised / 55)) * reflect;
    weft[j] = 255;
    weft[j + 1] = 243;
    weft[j + 2] = 183;
    weft[j + 3] = 17 * Math.round(score * 15);
  }
  await encode(sharp(weft, { raw: { width: w, height: info.height, channels: 4 } }), '8-weft', 89);
}

// Keep the snow terrace and its long stair on one sheet. They meet the
// middle painting along the shared bend just above the second watchtower.
function lookout() {
  return `<defs>
    <linearGradient gradientUnits="userSpaceOnUse" id="ridge" x1="0" y1="760" x2="0" y2="838">
      <stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="terrace"><rect width="724" height="840" fill="url(#ridge)"/></mask>
  </defs>
  <image width="724" height="975" href="${png('terrace')}" preserveAspectRatio="none" mask="url(#terrace)"/>`;
}

// The square at the top of the lacquer panel restores the black ground
// around the moon. Join below the last curl of the red cloud.
function moon() {
  return `<defs>
    <linearGradient gradientUnits="userSpaceOnUse" id="sky" x1="0" y1="553" x2="0" y2="590">
      <stop stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <mask id="zenith"><rect width="724" height="600" fill="url(#sky)"/></mask>
  </defs>
  <image width="724" height="724" href="${png('moon')}" mask="url(#zenith)"/>`;
}

// Reserve the reflective portions of the shell and the red solar disc.
// A small atlas keeps the empty sky out of the animation layers. The
// alpha channel preserves the tiny lines between adjacent pieces of shell.
async function inlay() {
  const patches = [];
  const plate = sharp(path.join(dest, '10-1.webp'));
  let top = 0;
  for (const [left, y, w, h] of [
    [260, 84, 416, 412],
    [0, 694, 368, 496],
    [14, 2504, 412, 406],
  ]) {
    const raw = { width: w / 2, height: h / 2, channels: 4 };
    const data = await plate
      .clone()
      .extract({ left, top: y, width: w, height: h })
      .resize(w / 2)
      .ensureAlpha()
      .raw()
      .toBuffer();
    for (let k = 0; k < data.length; k += 4) {
      const r = data[k],
        g = data[k + 1],
        b = data[k + 2];
      const red = y > 2400;
      // Bronze and cinnabar receive a warm glint. Pearl shifts from
      // pale malachite into the pink of an exposed flake.
      const facet = Math.min(1, Math.max(0, (r - b - 8) / 66));
      const shine = red ? (r - 86) / 128 : (g - 73) / 166;
      data[k] = red ? 255 : 154 + Math.round(100 * facet);
      data[k + 1] = red ? 123 : 248 - Math.round(68 * facet);
      data[k + 2] = red ? 36 : 242 - Math.round(38 * facet);
      data[k + 3] = 17 * Math.round(15 * Math.max(0, Math.min(shine, 1)));
    }
    patches.push({ input: data, raw, top, left: 0 });
    top += raw.height;
  }
  const create = { width: 208, height: top, channels: 4, background: '#00000000' };
  await encode(sharp({ create }).composite(patches), '10-shell', 91);
}

async function landscape(n) {
  const a = await sharp(raw(n)).metadata(),
    b = await sharp(raw(n + 'b')).metadata();
  const { join: edge, shift: dy, trim = 0 } = inscriptions[n];
  const lowHeight = (width * b.height) / b.width;
  const plate = svg(
    width,
    Math.round(height),
    `
  <defs>
    <linearGradient gradientUnits="userSpaceOnUse" id="blend" x1="0" y1="${edge - 39}" x2="0" y2="${edge + 39}">
      <stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/>
    </linearGradient>
    <mask id="join" maskUnits="userSpaceOnUse" x="0" y="0" width="724" height="3041">
      <rect width="724" height="3041" fill="url(#blend)"/>
    </mask>
  </defs>
  <image id="high" width="724" height="${(width * a.height) / a.width}" href="${png(n)}"/>
  <image id="low" width="724" y="${height - lowHeight - dy}" height="${lowHeight + dy + trim}" preserveAspectRatio="none" mask="url(#join)" href="${png(n + 'b')}"/>
  ${n === 7 ? market() : n === 9 ? lookout() : n === 10 ? moon() : ''}`,
  );
  fs.writeFileSync(path.join(src, n + '-plate.svg'), plate);
  await encode(sharp(Buffer.from(plate)), n + '-1');
}
const kai = JSON.parse(fs.readFileSync(path.join(src, 'kai.json'), 'utf8'));
const join = a => a.join('');
const outlines = text =>
  [...new Set(text)].map(c => '<path id="k' + c + '" d="' + kai[c][4] + '"/>').join('');
function letter(c, x, y, w, h = w) {
  const [a, b, iw, ih] = kai[c];
  const s = Math.min(w / iw, h / ih);
  return (
    '<use href="#k' +
    c +
    '" transform="translate(' +
    x +
    ' ' +
    y +
    ') scale(' +
    s.toFixed(6) +
    ' -' +
    s.toFixed(6) +
    ') translate(' +
    -a +
    ' ' +
    -b +
    ')"/>'
  );
}
function column(str, x, y, w, step, fill, weight = 0) {
  return (
    '<g fill="' +
    fill +
    '" stroke="' +
    fill +
    '" stroke-width="' +
    weight +
    '" stroke-linejoin="round">' +
    join([...str].map((c, i) => letter(c, x, y + i * step, w))) +
    '</g>'
  );
}

function seal(w, h, str) {
  return `<g transform="rotate(-2)">
 <path d="M-14 -6L-10 -7L10 -7L14 -6L14 40L12 42L-12 42L-14 40Z" fill="#bc3924"/>
 <path d="M-12 -4L11.8 -4.8L11.5 39.2L-11.3 39L-12 -4" fill="none" stroke="#fff5df" stroke-width=".95"/>
 ${column(str, 0, 7, w, h, '#fffbf0', 39)}
 <path d="M-15 6h2m-1 22l3 1m-3 -2l2 .2m18 14l3 -1m5 -9l-4 .6m-3 -39v2" stroke="white" stroke-width="1.3"/>
 </g>`;
}

// Read the first line of the verse down the right side. The irregular edge
// of each impression and the short dry cuts are part of the same seal.
const inscriptions = require('./plates.json');
async function lettering(n) {
  const {
    volume,
    theme,
    verse: [first, last],
    ink,
    brush: [file, w, h, box],
    tint,
  } = inscriptions[n];
  const brush = `<svg ${n < 7 ? 'x="38" y="8" width="82" height="297"' : 'x="39" y="8" width="81" height="295"'} viewBox="${box}">
    <defs><filter id="gilt" color-interpolation-filters="sRGB">
      <feFlood flood-color="${ink}"/><feComposite operator="in" in2="SourceAlpha"/>
    </filter></defs>
    <image width="${w}" height="${h}" href="${png(file)}" ${tint ? 'filter="url(#gilt)"' : ''}/>
  </svg>`;
  const mark =
    theme.length === 3
      ? `<g transform="rotate(-2)"><path d="M-14 -5L-10 -7H11L14 -4V51L12 54H-11L-14 50Z" fill="#b73720"/>
    <path d="M-12 -4H11.9V51H-12Z" fill="none" stroke="#ffedc3"/>
    ${column(theme, 0, 6, 17, 17.15, '#fff3d4', 15)}
    <path d="M-14 3l4 -.6m-3 21l1 2m0 24l4 1m21 -9l-2 2m-3 -49l-.4 3" stroke="#f6c57a" stroke-width="1.3"/></g>`
      : seal(18, 21, theme);
  const label = svg(
    660,
    960,
    `
    <defs>${outlines(volume + theme + first + last + '棋路圓滿')}</defs>
    ${brush}
    ${column(volume, 19, 113 - (volume.length - 3) * 23, 17, 23, ink, 11)}
    <g transform="translate(19 190) scale(.94)">${mark}</g>
    ${column(first, 188, 18, 21.4, 29, ink, 12)}
    ${column(last, 153, 24, 21.4, 29, ink, 12)}
    <g transform="translate(153 164) scale(.72)">${seal(18, 21, '棋路')}</g>
    <g transform="translate(162 230) scale(1.3)">${seal(18, 21, '圓滿')}</g>`,
    '0 0 220 320',
  );
  fs.writeFileSync(path.join(src, n + '-inscriptions.svg'), label);
  await encode(sharp(Buffer.from(label)), n + '-ink', 98);
}

// Use the same hem, embroidery and pinning points as the approved third scroll.
// The ivory emblems follow the country seen along each route.
const badges = {
  flax4: `<g stroke-linecap="round" stroke-linejoin="round">
    <circle cx="6.2" cy="-7" r="3.6" fill="#ba6f43"/>
    <path d="M-15 6Q-9 3 -5 -5L-2 -12Q1 -9 3 -2L6 3L9 -2L14 6Q7 10 0 8Z" fill="#697455" stroke="#775226"/>
    <path d="M-14 6L-7 2L-5 -1L-2 -10L-2 -1L1 1L4 5L-3 3L-6 6M7 5L9 0L12 5Z" fill="#f6e6bb"/>
    <path d="M-12 8Q-5 8 6 5Q14 4 10 7Q8 8 6 7M-5 11Q-2 10 3 10" fill="none" stroke-width="1.1" stroke="#93572e"/>
  </g>`,
  flax5: `<circle cy="-8.4" r="4.8" fill="#b75029"/>
    <path d="M-14 3Q-8 1 -5 -2Q0 3 12 4Q0 5 -9 9Z" fill="#ab642c"/>
    <path d="M-6 11Q0 6 14 5Q5 8 1 13Z" fill="#8c481b"/>
    <path d="M-14 -.5Q-7 -6 -6 -5M3 0Q8 -4 12 -6M6 .8L14 -2M-10 6L-5 1" stroke="#a76229" fill="none" stroke-width="1.35"/>`,
  flax6: `<path d="M-13 7Q-7 6 -7 0Q-12 -2 -14 -9Q-7 -8 -5 -3Q-2 3 -13 10M4 10Q12 4 14 -7Q8 -6 7 0" fill="#526740"/>
    ${Array.from({ length: 5 }, (_, i) => `<path d="M0 2Q-10 -7 -4 -11Q1 -15 5 -10Q7 -5 0 2" transform="rotate(${72 * i})" fill="#c25c4a" stroke="#96372b" stroke-width=".8"/>`).join('')}
    <circle r="4.5" fill="#ecad77"/><circle r="2.6" fill="#f9e3a2"/>`,
  // Figured paper lantern, ribboned pearl and the gate of the border fort.
  flax7: `<g stroke-linecap="round" stroke-linejoin="round">
    <path d="M-1 -15L0 -12M0 7L0 13" stroke="#7b411c" stroke-width="1.6"/>
    <path d="M-10 -3Q-10 -10 0 -10T10 -3Q11 6 0 6T-10 -3" fill="#b83c1b" stroke="#8a441e" stroke-width="1.1"/>
    <path d="M0 -10C-8 -10 -8 6 0 6C8 6 8 -10 0 -10" fill="#e78b2b" stroke="#ffda7e"/>
    <path d="M0 -10Q-3 -2 0 6Q3 -2 0 -10" fill="#fff4b2"/>
    <path d="M-4 -11H4M-4 6H4" stroke="#72401e" stroke-width="2.4"/>
    <path d="M0 8L-2.5 13.6H2.5Z" fill="#a93617" stroke="#a93617" stroke-width="1.1"/>
  </g>`,
  flax8: `<g stroke-linejoin="round" stroke-linecap="round">
    <path d="M-2 9Q6 11 10 5Q14 2 11 -5Q10 -1 8 -1Q10 -6 4 -13Q6 -5 0 -8Q-4 -11 -4 -14Q-6 -9 -2 -5Q-9 -8 -10 -5L-8 0Q-12 -2 -13 -5Q-13 3 -8 6Q-4 12 -8 13Z" fill="#b74623"/>
    <circle cy="2" r="7.6" fill="#245952" stroke="#643e24" stroke-width="1"/>
    <path d="M-5 4C-7 -3 3 -7 5 0C7 6 -2 9 -3 4Q-4 0 0 0T1 4" fill="none" stroke="#ffe6a9" stroke-width="1.6"/>
  </g>`,
  flax9: `<g fill="#525960">
    <path d="M-14 -1L-8 1V-5H-9V-7H-5V-5H-2V-7H2V-5H5V-7H9V-5H8V1L14 -1L13 6Q7 7 5 10L-7 10L-13 6Z"/>
    <path d="M-11 -8Q-7 -8 -4 -10L0 -13L5 -10Q7 -9 11 -9L7 -6L2 -7L-5 -6Z" fill="#8e4220"/>
    <path d="M-8 7L-6 -3H6L8 7L5 9H-5Z" fill="#827263"/>
    <path d="M-3 10V5C-3 1 3 1 3 5V10ZM-6 0V-2H-4V0ZM4 -2H6V0H4Z" fill="#fff3cc"/>
    <path d="M-12 4L-7 6M7 6L12 4M-6 -4H6" stroke="#eac485" stroke-width="1.15"/>
  </g>`,
  // Seven gilt stars of the Northern Dipper, a ginkgo fan and a cobalt jar.
  flax10: `<g stroke-linejoin="round">
    <circle r="14" fill="#432628" stroke="#945d33" stroke-width="1.1"/>
    <path d="M-11 5L-7 0L-2 -2L2 -8L10 -5L8 2L0 0L2 -8" fill="none" stroke="#f2bb6a" stroke-width="1.45"/>
    ${[
      [-11, 5],
      [-7, 0],
      [-2, -2],
      [2, -8],
      [10, -5],
      [8, 2],
      [0, 0],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.85" fill="#fff3c4"/>`)
      .join('')}
    <path d="M-7 8Q1 6 8 6Q0 12 -7 8" fill="#c46336"/>
  </g>`,
  flax11: `<g stroke="#874320" stroke-linecap="round">
    <path d="M-5 14Q0 12 0 5Q-8 4 -14 -2Q-16 -7 -11 -10Q-9 -14 -4 -13Q1 -15 0 -8Q2 -13 6 -12Q11 -12 12 -8Q17 -5 13 -1Q10 3 1 5Q1 12 -5 14Z" stroke-width="1.2" fill="#d8872a"/>
    <path d="M-13 -6Q-9 -3 0 5L-9 -10M-3 -12L0 5L5 -11M10 -8L0 5Q7 0 13 -4" fill="none" stroke-width="1.15" stroke="#ffe095"/>
  </g>`,
  flax12: `<g stroke-linecap="round" stroke-linejoin="round">
    <path d="M-6 -12H6L5 -8Q15 -5 10 3L6 11V13H-6V11L-10 3Q-15 -5 -5 -8Z" fill="#fafafa" stroke="#193b7b" stroke-width="1.8"/>
    <path d="M-5 -9H5M-10 -4Q0 -1 10 -4M-7 7Q0 9 7 7M-6 10H6" fill="none" stroke="#244b8a" stroke-width="1.4"/>
    <path d="M-1 2C-6 0 -2 -3 0 0C1 -3 6 0 3 2C7 4 2 7 1 4Q-4 8 -1 2M-1 3Q-8 4 -8 -1Q-4 -1 -1 3M3 4Q6 0 9 0Q9 5 3 4" stroke="none" fill="#284e89"/>
  </g>`,
  flax13: `<g stroke-linecap="round" stroke-linejoin="round">
    <path d="M-10 9H10L13 12H-13Z" fill="#e9c788" stroke="#995023" stroke-width="1"/>
    <path d="M-9 -3V8M9 -3V8M-4 -3V8M4 -3V8" stroke="#8a3123" stroke-width="2"/>
    <path d="M-11 -4H11V-1H-11Z" fill="#20504d"/>
    <path d="M-13 -8Q-11 -7 -7 -9H7Q11 -7 13 -8M-7 -9Q-9 -5 -15 -5Q-9 -1 0 -3Q8 -1 15 -5Q8 -5 7 -9Z" fill="#e59823" stroke="#90481d" stroke-width="1.15"/>
    <path d="M-8 -11L-7 -9H7L8 -11M-3 9H3V12H-3Z" fill="#fff5c2" stroke="#93421a" stroke-width="1"/>
    <path d="M-5 -8L-8 -5M-2 -8L-3 -5M2 -8L3 -5M5 -8L8 -5" stroke="#ffef9a" stroke-width="1.1"/>
  </g>`,
  flax14: `<g transform="rotate(35)" stroke-linejoin="round">
    <path d="M-6 3Q-2 0 -2 -5V-12L-4 -14Q-1 -18 2 -15V-6Q2 -1 6 3C15 19 -15 19 -6 3Z" stroke="#733620" stroke-width="1.3" fill="#b25533"/>
    <path d="M-4 4Q0 -3 4 4C12 16 -12 16 -4 4" fill="#f9d285"/>
    <path d="M-5 -12H5M-5 -9H5M-5 9H5" stroke="#63291b" stroke-width="1.9"/>
    <path d="M-1 -7V9M1 -7V9" stroke="#76302a" stroke-width=".85"/>
  </g>`,
  flax15: `<g stroke-linecap="round" stroke-linejoin="round">
    <path d="M-14 4L-7 -6L-4 -2L1 -13L10 0L14 4L0 11Z" fill="#257573" stroke="#285653"/>
    <path d="M-12 3L-7 -3L-4 2L1 -10L5 -3M1 -10L2 -4" fill="none" stroke="#ffe3a1" stroke-width="1.2"/>
    <path d="M-14 3Q-9 -2 -2 4T14 1Q16 9 7 13Q-6 18 -14 3" fill="#165d6e"/>
    <path d="M-14 4Q-10 -1 -2 4T14 1M-11 7Q-8 5 -3 8T11 7M-7 11Q1 15 6 11" fill="none" stroke-width="1.5" stroke="#fde4af"/>
  </g>`,
};
const palettes = {
  jade: ['#062c2d', '#126352', '#0c544d', '#247763', '#113e39', '#052e2c', '#efd39a', '#132a25'],
  red: ['#8b170c', '#db3820', '#bc2112', '#ec4c26', '#a3150b', '#781508', '#ffe59b', '#641d11'],
  flax: ['#b59458', '#fff9e2', '#f5e8bf', '#fffcdf', '#ebd297', '#bf9f65', '#a26e30', '#643b1d'],
};
function fabric(id, c) {
  const pale = id.startsWith('flax'),
    edge = c[6],
    ink = c[7];
  const hem =
    'M-23 0H23C23 13 22.3 31 23.8 49L24.8 72L20.2 76L16.4 73L15.1 55L12.4 58L13.5 67L9.7 71L6.3 68L5.5 60L3 62L3.9 72L0 76L-4.2 72L-3.2 62L-5.8 60L-6.7 68L-10.3 71L-13.5 67L-12.8 58L-15.5 55L-17 73L-21 76L-25.3 72L-23.8 48Q-22.2 18 -23 0Z';
  return `
 <linearGradient id="${id}Silk" x1="0" y1=".36" x2="1" y2=".47">
 ${join(c.slice(0, 6).map((col, i) => '<stop offset="' + [0, 0.16, 0.39, 0.66, 0.87, 1][i] + '" stop-color="' + col + '"/>'))}
 </linearGradient>
 <g id="${id}Cloth" stroke-linecap="round" stroke-linejoin="round">
  <path d="${hem}" fill="url(#${id}Silk)" stroke="${ink}" stroke-width="1.6"/>
  <path d="${hem}" fill="url(#shadeSilk)" opacity="${pale ? 0.31 : 0.58}"/>
  <path d="M-21 0C-20 28 -21 54 -23 71L-20.7 73L-19 71L-17 51Q-6 60 0 60Q6 60 17 51L18.9 71L20.1 73L22.5 71Q20.3 39 21 0Z" fill="none" stroke="${edge}" stroke-width="1.25" opacity=".95"/>
  <path d="M-18 5L-18.5 49Q0 65 18.5 49L18 5Z" fill="none" stroke="${edge}" stroke-width=".62" opacity=".89"/>
  <path d="M-21 1Q0 3 21 1L21 4Q2 6 -21 4Z" fill="${ink}" opacity=".35"/>
  <path d="M-15 3Q-12 11 -12 23L-9 3M-2 2Q3 5 7 20L6 3M-11 70L-12 48L-7 63M17 69L16 36L22 58" fill="${ink}" opacity=".14"/>
  <path d="M-20 3Q-18 39 -22 70L-16 41M-3 4L-3 25L1 6M11 3L14 21L18 4" fill="#fff8d9" opacity=".14"/>
  <g transform="translate(0 28)">
   <circle r="17.7" fill="${ink}" fill-opacity="${pale ? 0.035 : 0.24}" stroke="${edge}" stroke-width="1.1"/>
   <circle r="16.1" fill="none" stroke="${edge}" stroke-dasharray="1 2.37" stroke-width=".7" opacity=".8"/>
   ${
     pale
       ? badges[id]
       : `
    <g transform="translate(.3 1.15)">${column('戰', 0, 0, 26, 0, ink, 29)}</g>
    ${column('戰', 0, 0, 26, 0, '#fff1c3', 19)}`
   }
  </g>
  <g stroke="${edge}" stroke-width="1" fill="none">
   <path d="M-16 49Q-10 51 -8 48C-7 45 -14 45 -12 48Q-11 49 -10 48M-9 51Q-5 50 -2 52L0 54L2 52Q6 50 9 51M16 49Q10 51 8 48C7 45 14 45 12 48Q11 49 10 48M-5 48Q0 51 5 48"/>
   <path d="M-13 -2V3M-10 -2V3M10 -2V3M13 -2V3M-2 63L0 67L2 63" stroke-width="1.25"/>
  </g>
 </g>`;
}

// Fixed cost as the catalogue grows. Share the two 戰 fabrics and the
// second impression. Load only this painting's unreached emblem.
async function silks(maps) {
  const names = ['jade', 'red', ...maps.map(n => 'flax' + n)];
  const defs = `<defs>${outlines('戰')}
    <linearGradient id="shadeSilk" x2=".07" y2="1">
      <stop stop-color="#2d100b" stop-opacity=".95"/><stop offset=".12" stop-color="#faf0ca" stop-opacity=".15"/><stop offset=".57" stop-color="#351e14" stop-opacity="0"/><stop offset="1" stop-color="#230d05" stop-opacity=".82"/>
    </linearGradient>
    ${names.map(id => fabric(id, palettes[id] || palettes.flax)).join('')}</defs>`;
  const panel = (id, i) => `<use href="#${id}Cloth" x="${28 + 56 * i}" y="4"/>`;
  const common = [panel('jade', 0), panel('red', 1), column('戰', 140, 42, 41, 0, '#fffad0', 13)];
  const cells = maps.map(n => panel('flax' + n, 0));
  const sheet = panels =>
    svg(panels.length * 224, 336, defs + panels.join(''), '0 0 ' + panels.length * 56 + ' 84');
  const combined = sheet([...common, ...maps.map((n, i) => panel('flax' + n, 3 + i))]);
  fs.writeFileSync(path.join(src, 'standards.svg'), combined);
  await encode(sharp(Buffer.from(sheet(common))), 'silks', 99);
  for (const [i, cell] of cells.entries())
    await encode(sharp(Buffer.from(sheet([cell]))), maps[i] + '-standard', 99);
}
(async () => {
  const maps = Object.keys(inscriptions)
    .map(Number)
    .filter(n => fs.existsSync(path.join(src, n + '.png')));
  if (!maps.length) throw new Error('No numbered scroll masters in ' + src);
  await silks(maps);
  if (process.argv.includes('--standards')) return;
  for (const n of maps) {
    await lettering(n);
    if (!process.argv.includes('--ink')) await landscape(n);
  }
  if (!process.argv.includes('--ink')) {
    if (maps.includes(6)) await encode(sharp(raw('ferry')).resize({ width: 600 }), '6-ferry');
    if (maps.includes(8)) await silkRelief();
    if (maps.includes(10)) await inlay();
  }
})();
