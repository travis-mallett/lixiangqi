// One set of fixed targets and portrait offsets for all scrolls.
function marker(i, type) {
  const [x, y] = coords[i];
  const [name, state, k] = [
    ['flax', 'future', scene.futureScale ?? 0.84],
    ['red', 'next', 1.21],
    ['jade', 'cleared', 1],
  ][type];
  const h = type === 1 ? 146 : 118;
  return `<g transform="translate(${x} ${y})">
    <g class="standard" transform="scale(${k})">
      <use href="#staff"/><g transform="translate(0 -93)">
        <g class="fabric"><use href="#${name}Cloth"/></g>
      </g>
    </g>
    <g class="station ${state}" data-step="${i + 1}" role="button" tabindex="0" aria-label="${i + 1}">
      <rect class="hit" x="-56" y="${5 - h}" width="112" height="${h}" rx="19"/>
    </g>
  </g>`;
}
const markers = coords.map(([x, y, dx, dy = 75], i) => [
  marker(i, 0),
  marker(i, 1),
  marker(i, 2),
  `<g id="portrait" transform="translate(${x + dx} ${y - dy})"><use href="#guest"/></g>`,
]);

function show(n, center = true) {
  progress = n;
  document.getElementById('stops').innerHTML = markers
    .map((set, i) => set[i < n ? 2 : i === n ? 1 : 0])
    .join('');
  document.getElementById('who').innerHTML = markers[Math.max(0, n - 1)][3];
  paper.querySelectorAll('.leg').forEach((leg, i) => {
    leg.setAttribute('class', 'leg ' + (i === n - 1 ? 'live' : i < n ? 'done' : ''));
  });
  paper.classList.toggle('arrived', n === 15);
  syncCloth();
  if (center) locate();
}

function papers() {
  const rect = paper.getBoundingClientRect(),
    k = rect.width / width;
  for (const [id, hide] of [
    ['slip', rect.top > -(scene.slipAt ?? 124) * k],
    ['poem', rect.bottom < innerHeight + 210 * k],
  ]) {
    const button = document.getElementById(id);
    button.classList.toggle('hidden', hide);
    button.inert = hide;
  }
}

// The host owns progress, navigation, persistence and the authenticated picture.
// The scroll can only ask the host to select a step.
function announce(step) {
  if (window.MapSteps) window.MapSteps.postMessage(String(step));
  else if (parent !== window) parent.postMessage({ step }, window.location.origin);
}
function locate(smooth = true) {
  const rect = paper.getBoundingClientRect();
  const k = rect.width / width;
  const y = progress === 15 ? (scene.arrivalFocus ?? 345) : coords[progress][1] - 62;
  let focus = innerHeight * 0.48;
  if (progress > 0 && progress < 15) {
    // Leave the last landing and portrait above Solve Puzzles when they fit.
    // On a long leg the red standard still clears the scroll selector.
    const [, foot, , lift = 75] = coords[progress - 1];
    const landing = foot + Math.max(5, 71 - lift);
    const top = 68 + (141 - 62) * k;
    const bottom = innerHeight - 76 - (landing - y) * k;
    focus = Math.min(focus, Math.max(top, bottom));
  }
  scrollTo({
    top: Math.max(0, scrollY + rect.top + y * k - focus),
    behavior: smooth && !limited.matches ? 'smooth' : 'instant',
  });
}
let flight = 0;
function movePortrait(before, after) {
  const portrait = document.querySelector('#portrait');
  const transform = portrait.transform.baseVal.getItem(0).matrix;
  const end = [transform.e, transform.f];
  const old = document.createElementNS(paper.namespaceURI, 'g');
  old.innerHTML = markers[Math.max(0, before - 1)][3];
  const start = old.firstElementChild.transform.baseVal.getItem(0).matrix;
  const [x, y] = coords[after - 1];
  const ink = document.createElementNS(paper.namespaceURI, 'ellipse');
  ink.setAttribute('fill', 'none');
  ink.setAttribute('stroke', '#f6d88c');
  ink.setAttribute('stroke-width', '2.2');
  ink.setAttribute('cx', x);
  ink.setAttribute('cy', y);
  document.querySelector('#feet').append(ink);
  const begin = performance.now();
  function pose(now) {
    const t = Math.min(1, (now - begin) / 1280);
    const u = t * t * (3 - 2 * t),
      arc = Math.sin(t * Math.PI);
    if (t >= 1 || limited.matches) {
      portrait.setAttribute('transform', 'translate(' + end.join(' ') + ')');
      ink.remove();
      return;
    }
    const px = start.e + (end[0] - start.e) * u;
    const py = start.f + (end[1] - start.f) * u - arc * (before ? 34 : 11);
    portrait.setAttribute('transform', 'translate(' + px + ' ' + py + ') scale(' + (1 + arc * 0.08) + ')');
    ink.setAttribute('rx', 18 + t * 63);
    ink.setAttribute('ry', 4 + t * 15);
    ink.setAttribute('opacity', arc * 0.95);
    flight = requestAnimationFrame(pose);
  }
  pose(begin);
}
let initial = true;
window.setCourse = function ({ completed, picture, paused, advance = false, labels }) {
  if (typeof paused === 'boolean') {
    halt = paused;
    if (ready) resume();
  }
  if (!Number.isInteger(completed) || completed < 0 || completed > 15) return;
  if (typeof picture === 'string' && /^data:image\/(png|jpeg|webp|avif);base64,/.test(picture)) {
    document.getElementById('scholar').setAttribute('href', picture);
  }
  if (!initial && completed === progress) return;
  const before = advance ? Math.max(0, completed - 1) : progress;
  cancelAnimationFrame(flight);
  document.querySelectorAll('#feet > ellipse').forEach(el => el.remove());
  if (initial && advance) {
    show(before, false);
    locate(false);
  }
  show(completed, false);
  if (labels)
    document.querySelectorAll('[data-step]').forEach((el, i) => el.setAttribute('aria-label', labels[i]));
  if (advance && completed && !limited.matches) movePortrait(before, completed);
  locate(!initial || advance);
  initial = false;
  papers();
  document.body.classList.add('loaded');
};
function select(e) {
  const item = e.target.closest('[data-step]');
  if (item) {
    e.preventDefault();
    announce(Number(item.dataset.step));
  }
}
paper.addEventListener('click', select);
paper.addEventListener('keydown', e => {
  if (e.key === 'Enter' || e.key === ' ') select(e);
});
document.getElementById('slip').onclick = () =>
  scrollTo({ top: 0, behavior: limited.matches ? 'instant' : 'smooth' });
document.getElementById('poem').onclick = () =>
  scrollTo({ top: document.body.scrollHeight, behavior: limited.matches ? 'instant' : 'smooth' });
addEventListener('scroll', papers, { passive: true });
let lastWidth = innerWidth;
addEventListener('resize', () => {
  if (lastWidth !== innerWidth) locate(false);
  lastWidth = innerWidth;
  papers();
});
addEventListener('message', e => {
  if (e.origin !== window.location.origin) return;
  if (e.source === parent && e.data?.course) window.setCourse(e.data.course);
});
startScene().then(() => announce(0));
