import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const load = path => JSON.parse(readFileSync(path, 'utf8'));
const catalog = load('ui/board/src/catalog.json');
const hash = load('public/compiled/manifest.json').css['analyse.gameNotebook'];
const css = readFileSync(`public/css/analyse.gameNotebook.${hash}.css`, 'utf8');
const image = path =>
  `url(data:image/${path.endsWith('.svg') ? 'svg+xml' : 'webp'};base64,${readFileSync('public/' + path).toString('base64')})`;
const rows = new Map();
for (const family of [catalog, catalog.janggi, catalog.jungle]) {
  for (const board of family.boards) {
    for (const [geometry, path] of Object.entries(board.geometries)) {
      const [, , w, h] = readFileSync('public/' + path, 'utf8')
        .match(/viewBox="([^"]+)"/)[1]
        .split(/\s+/)
        .map(Number);
      const texture = board.textures?.[geometry];
      const layers = image(path) + (texture ? ',' + image(texture) : '');
      const tag = geometry.startsWith('three-player') ? 'div class="graph-board__artwork-frame"' : 'cg-board';
      if (!rows.has(geometry)) rows.set(geometry, []);
      rows
        .get(geometry)
        .push(
          `<figure><div class="game-notebook__board" style="width:${Math.min(126, (128 * w) / h)}px;aspect-ratio:${w}/${h};--art:${layers}"><${tag}></${tag.split(' ')[0]}></div><figcaption>${board.key}</figcaption></figure>`,
        );
    }
  }
}
mkdirSync('data/local', { recursive: true });
writeFileSync(
  'data/local/board-outline-review.html',
  `<!doctype html><meta charset="utf-8"><title>Private analysis board outlines</title><style>${css}
body{--c-link:#4295e5;font:14px system-ui;background:#202020;color:white;margin:18px}
body:has(#light:checked){background:#f5f5f5;color:#212121}section{display:grid;grid-template-columns:repeat(6,1fr);gap:12px}
figure{margin:0;display:grid;place-items:center;grid-template-rows:140px 24px}figcaption{font-size:12px}
.game-notebook__board{position:relative}cg-board::before,.graph-board__artwork-frame{content:"";position:absolute;inset:0;background-image:var(--art);background-size:100% 100%;animation-play-state:paused!important}
body:has(#peak:checked) .game-notebook__board>* ,body:has(#peak:checked) cg-board::before{animation-delay:-3s!important}
h3{margin:12px 0 0}
</style><label><input type=checkbox id=light> Light background</label> <label><input type=checkbox id=peak> Peak glow</label>
${[...rows].map(([geometry, items]) => `<h3>${geometry}</h3><section>${items.join('')}</section>`).join('')}`,
);
