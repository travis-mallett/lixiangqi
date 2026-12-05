import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, init } from 'snabbdom';

import type { JieqiCapture } from '../src/game/jieqi';
import { capturedPieces } from '../src/game/view/captures';

const patch = init([attributesModule]);
const ledger: JieqiCapture[] = [
  { side: 'black', square: 'a10', concealed: true, ply: 1 },
  { side: 'black', square: 'b10', concealed: true, ply: 3 },
  { side: 'black', square: 'c10', concealed: false, role: 'horse', ply: 5 },
  { side: 'black', square: 'd10', concealed: false, role: 'horse', ply: 7 },
  { side: 'red', square: 'a1', concealed: true, ply: 8 },
];

function render(captures: JieqiCapture[], ply: number): HTMLElement {
  return patch(document.createElement('div'), capturedPieces(captures, 'black', ply, 'top'))
    .elm as HTMLElement;
}

test('live hidden captures group as backs, without revealing a role or dimming them', () => {
  const tray = render(ledger, 8);
  assert.equal(tray.querySelectorAll('[data-count="2"]').length, 2);
  assert.equal(tray.querySelectorAll('.capture-engraving').length, 6);
  assert.equal(tray.querySelectorAll('piece._-piece').length, 1);
  assert.equal(tray.querySelectorAll('piece.n-piece').length, 1);
  assert.deepEqual(
    [...tray.querySelectorAll('.jieqi-captures__count')].map(n => n.textContent),
    ['2', '2'],
  );
  assert.equal(tray.querySelector('.jieqi-captures__piece--concealed'), null);
  assert.match(tray.querySelector('[data-count="2"]')!.getAttribute('aria-label')!, / × 2$/);
});

test('finished replay keeps hidden-at-capture and revealed-at-capture groups distinct', () => {
  const revealed = ledger.map(capture => ({ ...capture, role: capture.role ?? 'horse' }));
  const tray = render(revealed, 8);
  assert.equal(tray.querySelectorAll('[data-count="2"]').length, 2);
  assert.equal(tray.querySelectorAll('piece.n-piece').length, 2);
  assert.equal(tray.querySelectorAll('.jieqi-captures__piece--concealed').length, 1);
  assert.equal(
    tray.querySelector('.jieqi-captures__piece--concealed .jieqi-captures__count')!.textContent,
    '2',
  );
});

test('replay filters captures by ply before grouping and removes stale badges when rewound', () => {
  let tray = patch(document.createElement('div'), capturedPieces(ledger, 'black', 8, 'top'));
  tray = patch(tray, capturedPieces(ledger, 'black', 1, 'top'));
  const element = tray.elm as HTMLElement;
  assert.equal(element.querySelectorAll('piece').length, 1);
  assert.equal(element.querySelector('.jieqi-captures__count'), null);
  tray = patch(tray, capturedPieces(ledger, 'black', 0, 'top'));
  assert.equal((tray.elm as HTMLElement).querySelectorAll('piece').length, 0);
  assert.equal((tray.elm as HTMLElement).querySelectorAll('.capture-engraving').length, 7);
});

test('empty slots reuse the Banqi engravings through the supplied asset service', () => {
  const node = patch(
    document.createElement('div'),
    capturedPieces([], 'red', 0, 'bottom', undefined, path => 'https://embed.invalid/' + path),
  ).elm as HTMLElement;
  assert.equal(node.querySelectorAll('img.capture-engraving').length, 7);
  assert.match(
    node.querySelector('img')!.src,
    /^https:\/\/embed.invalid\/piece\/default-wood\/rail\/rK.svg$/,
  );
  assert.equal(node.querySelector('piece'), null);
});

test('outlines follow captures without changing their chronological order or artwork size', () => {
  const tray = render(ledger, 8);
  const slots = [...tray.children];
  assert.ok(slots[0].querySelector('piece._-piece'));
  assert.ok(slots[1].querySelector('piece.n-piece'));
  assert.ok(slots.slice(2).every(slot => slot.querySelector('.capture-engraving')));
  assert.ok(slots.every(slot => slot.classList.contains('jieqi-captures__piece')));
});
