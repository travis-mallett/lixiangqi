import { JSDOM } from 'jsdom';
// Run from the repository root: node bin/gen/manchu-pieces.mjs
import { readFileSync, writeFileSync } from 'node:fs';

import { lettering } from './piece-lettering.mjs';

const parse = source => new JSDOM(source, { contentType: 'image/svg+xml' }).window.document;
const glyphs = parse(readFileSync(new URL('./manchu/glyphs.svg', import.meta.url), 'utf8'));
const dragon = parse(readFileSync(new URL('./manchu/banner-dragon.svg', import.meta.url), 'utf8'));
const catalogFile = new URL('../../ui/board/src/catalog.json', import.meta.url);
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'));
const traditional = new Set(['default-wood', 'xiangqi-wudang', 'xiangqi-paper-traditional', 'xiangqi-white']);
// Other collections generate their banners with the rest of their artwork.
const graphicalSets = {
  'xiangqi-western': { template: 'R', rim: '#ring' },
  'xiangqi-international': { template: 'Back', rim: '[data-piece-body]' },
  'xiangqi-white-international': { template: 'Back', rim: '#piece-ring circle' },
};

function graphicalBanner(source, key, color) {
  const doc = parse(source);
  const rim = doc.querySelector(graphicalSets[key].rim);
  const ink = rim.getAttribute('stroke');
  const palette = {
    '#333333': ink,
    '#000000': color === 'black' ? '#000000' : ink,
    '#e6e6e6': key === 'xiangqi-international' ? rim.getAttribute('fill') : '#fff',
    '#ffffff': '#fff',
  };
  if (key === 'xiangqi-western') {
    // Only the chariot template has the raised wooden face and its colored rim.
    palette['#000000'] = doc.querySelector('#lacquer stop:last-child').getAttribute('stop-color');
    palette['#e6e6e6'] = doc.querySelector('#piece-artwork ellipse[fill^="#"]').getAttribute('fill');
    palette['#ffffff'] = doc.querySelector('#ivory stop').getAttribute('stop-color');
    doc.getElementById('symbol').remove();
    doc.querySelector('defs').remove(); // Materials belonging to the removed chariot symbol.
  }

  // The drawing's viewBox is its original rim. Install it in the new rim's own
  // coordinate system so the two circles coincide, including the raised wooden face.
  const symbol = doc.importNode(dragon.documentElement, true);
  const radius = Number(rim.getAttribute('r') ?? rim.getAttribute('rx'));
  symbol.setAttribute('x', Number(rim.getAttribute('cx')) - radius);
  symbol.setAttribute('y', Number(rim.getAttribute('cy')) - radius);
  symbol.setAttribute('width', 2 * radius);
  symbol.setAttribute('height', 2 * radius);
  symbol.setAttribute('stroke-linecap', 'butt');
  symbol.setAttribute('stroke-miterlimit', '4');
  for (const path of symbol.querySelectorAll('path'))
    for (const attr of ['fill', 'stroke']) {
      const paint = path.getAttribute(attr);
      if (Object.hasOwn(palette, paint)) path.setAttribute(attr, palette[paint]);
    }
  rim.after(symbol);
  const result = doc.documentElement.outerHTML + '\n';
  doc.defaultView.close();
  return result;
}

for (const set of catalog.pieceSets.filter(
  set => traditional.has(set.key) || Object.hasOwn(graphicalSets, set.key),
))
  for (const [color, prefix] of [
    ['red', 'r'],
    ['black', 'b'],
  ]) {
    const template = graphicalSets[set.key]?.template ?? 'R';
    const source = readFileSync(
      new URL(`../../public/piece/${set.key}/${prefix}${template}.svg`, import.meta.url),
      'utf8',
    );
    const result = traditional.has(set.key)
      ? lettering(source, set.key, 'banner', glyphs, 'manchu-symbol')
      : graphicalBanner(source, set.key, color);
    const path = `piece/${set.key}/${prefix}M.svg`;
    writeFileSync(new URL(`../../public/${path}`, import.meta.url), result);
    set.variants.xiangqi.faces[color].banner = path;
  }
glyphs.defaultView.close();
dragon.defaultView.close();
writeFileSync(catalogFile, JSON.stringify(catalog, null, 2) + '\n');
