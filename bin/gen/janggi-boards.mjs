import { JSDOM } from 'jsdom';
import { readFileSync, writeFileSync } from 'node:fs';

import { boardTheme, boardThemes } from './board-theme.mjs';

const root = new URL('../../public/images/board/svg/', import.meta.url);
const grid =
  Array.from({ length: 10 }, (_, i) => `M58 ${59 + 98 * i}H842`).join('') +
  Array.from({ length: 9 }, (_, i) => `M${58 + 98 * i} 59V941`).join('');
const palaces = 'M352 59L548 255M548 59L352 255M352 745L548 941M548 745L352 941';
const marks = [[1, 2], [7, 2], [1, 7], [7, 7], ...[3, 6].flatMap(y => [0, 2, 4, 6, 8].map(x => [x, y]))]
  .map(([file, rank]) => `M${58 + 98 * file - 5} ${59 + 98 * rank - 5}l10 10m0 -10l-10 10`)
  .join('');

for (const theme of [...Object.keys(boardThemes), 'xiangqi-light-wood', 'xiangqi-cracked-stone']) {
  const dom = new JSDOM(readFileSync(new URL(theme + '.svg', root), 'utf8'), {
    contentType: 'image/svg+xml',
  });
  const doc = dom.window.document;
  const svg = doc.documentElement;
  if (theme in boardThemes) {
    const { ink, width, opacity, frame } = boardTheme(doc, theme, 98);
    const artwork = doc.getElementById('board-artwork');
    artwork.setAttribute('transform', 'translate(-450 -500)');
    artwork.setAttribute('style', '');
    artwork.setAttribute('opacity', String(opacity));
    artwork.innerHTML = `<g fill="none" stroke="${ink}" stroke-width="${width}">
      ${frame ? `<rect x="${58 - frame.offset}" y="${59 - frame.offset}" width="${784 + 2 * frame.offset}" height="${882 + 2 * frame.offset}" stroke="${frame.ink}" stroke-width="${frame.width}"/>` : ''}
      <path d="${grid}"/><path d="${palaces}"/><path d="${marks}"/></g>`;
  } else {
    const stone = theme === 'xiangqi-cracked-stone';
    doc.getElementById(stone ? 'grid-lines' : 'gridlines').setAttribute('d', grid);
    const mark =
      doc.getElementById('position-marks') ??
      doc.getElementById('engraving').querySelector('path:last-of-type');
    mark.setAttribute('d', marks);
    for (const el of svg.querySelectorAll('#river-labels,#letters,use[href="#letters"]')) el.remove();
  }
  svg.querySelector('title').textContent = 'Janggi — ' + theme;
  svg.querySelector('desc')?.remove();
  svg.querySelector('metadata')?.remove();
  writeFileSync(new URL(theme + '-janggi.svg', root), dom.serialize().replace(/^[\t ]+$/gm, '') + '\n');
  dom.window.close();
}
