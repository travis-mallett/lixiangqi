// Assemble the longer opening paintings from their original plates and two
// registered sections. The brushwork above and below the joins stays at 1:1.
// Run from the website root with the unpacked studio's masters as argument.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const masters = path.resolve(process.argv[2]);
const dest = path.resolve(__dirname, '../../../public/puzzle-map');
const width = 724;
const original = 2172;
const height = Math.round(width * 4.2);
const extra = height - original;
const passages = [
  // map, first break in the original, last row of the new panel before
  // the short connecting square, and the three cross-fades in overlap areas.
  [
    1,
    1324,
    924,
    [
      [-120, -38],
      [-96, -24],
      [42, 134],
    ],
  ],
  [
    2,
    1374,
    1006,
    [
      [-114, -48],
      [-90, -25],
      [32, 102],
    ],
  ],
  [
    3,
    1288,
    943,
    [
      [-149, -37],
      [-118, -21],
      [37, 165],
    ],
  ],
];

async function exportScroll([n, split, end, edges]) {
  const panel = split - 290;
  const join = panel + end - 246;
  const foot = split + extra;
  let defs = '',
    layers = '';
  function layer(name, y, h, edge, [a, b] = []) {
    const key = name === 'original' && y ? 'foot' : name;
    const mask = edge === undefined ? '' : ' mask="url(#' + key + ')"';
    if (mask) {
      defs += `
  <linearGradient id="${key}Fade" gradientUnits="userSpaceOnUse" x1="0" y1="${edge + a}" x2="0" y2="${edge + b}">
    <stop stop-color="white" stop-opacity="0"/><stop offset="1" stop-color="white"/>
  </linearGradient>
  <mask id="${key}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="url(#${key}Fade)"/>
  </mask>`;
    }
    layers += `
  <image href="${n}-${name}.png" x="0" y="${y}" width="${width}" height="${h}"${mask}/>`;
  }
  layer('original', 0, original);
  layer('middle', panel, width * 2, split, edges[0]);
  layer('join', join, width, panel + end, edges[1]);
  layer('original', extra, original, foot, edges[2]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>${defs}
</defs>${layers}
</svg>\n`;
  fs.writeFileSync(path.join(masters, n + '-plate.svg'), svg);
  const embedded = svg.replace(
    /href="([^"]+\.png)"/g,
    (_, file) =>
      'href="data:image/png;base64,' + fs.readFileSync(path.join(masters, file)).toString('base64') + '"',
  );
  const image = sharp(Buffer.from(embedded)).removeAlpha();
  const file = path.join(dest, n + '-1.webp');
  const result = await image
    .webp({ quality: n === 3 ? 97 : 96, smartSubsample: true, effort: 6 })
    .toFile(file);
  console.log(file, result.width, result.height, result.size);
}

(async () => {
  for (const passage of passages) await exportScroll(passage);
})();
