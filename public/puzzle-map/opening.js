// The opening scrolls have their own brush, brocade, footholds and silk motifs.
// The host, accessible markers, moving cloth and animation clock are shared with the later roads.
const paper = document.getElementById('scroll');
const { width, height } = paper.viewBox.baseVal;
const { number, stops: coords, arrival } = scene;
const limited = matchMedia('(prefers-reduced-motion:reduce)');
let progress = 0;
const fraction = n => n - Math.floor(n);
const badge = ['jade', 'red', 'flax'];
const texture = [0, 1, 2];

// Rasterise only the embroidery, once, from the same vectors as the still pose.
// A fourth tile contains the identical 戰 outline for the second impression.
function embroidery() {
  const ids = ['shadeSilk', 'k戰', ...badge.flatMap(id => [id + 'Silk', id + 'Cloth'])];
  const defs = ids.map(id => document.getElementById(id).outerHTML).join('');
  const panels = badge.map((id, i) => `<use x="${28 + 56 * i}" y="4" href="#${id}Cloth"/>`).join('');
  return (
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="896" height="336" viewBox="0 0 224 84">
      <defs>${defs}</defs>${panels}
      <use href="#k戰" transform="translate(196 42) scale(.046 -.046) translate(-514.5 -272)" fill="#fffdec" stroke="#ffeb87" stroke-width="16" stroke-linejoin="round"/>
    </svg>`,
    )
  );
}
const silkSheet = embroidery();
const greens = ['#455632', '#687039', '#5c743d', '#60774d', '#355e46', '#81904c'];

function stepBase([x, y], i) {
  if (number === 1) {
    // A tuft of pine needles hides the fourth footing.
    return i === 3 ? '' : `<use href="#ripples" x="${x}" y="${y}"/>`;
  }
  if (number === 2) return `<use href="#rest" x="${x}" y="${y}"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${[-3, 2, 0, -1.4, 3][i % 5]}) scale(${i % 2 ? 1 : -1} 1)"><use href="#leaf${i % 3}"/></g>`;
}

document.getElementById('course').innerHTML = coords
  .map((point, i) => {
    const end = coords[i + 1] ?? arrival;
    return trail(i, point, [...scene.path[i], end[0], end[1]]);
  })
  .join('');
document.getElementById('feet').innerHTML = coords.map(stepBase).join('');
