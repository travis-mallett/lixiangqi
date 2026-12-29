import assert from 'node:assert/strict';
import { test } from 'node:test';

import { continuesLine, showBranch } from '../src/trainerGuide.ts';

// Practice decisions use the move order. Different orders can reach the same
// position, and a change of notation can relabel an unchanged line.
const steps = (moves: string[], notation = '') =>
  moves.map((move, index) => ({ move, ply: index + 1, notation, chip: '', fen: '' }));

test('opening practice skips replay only for the submitted answer and one direct reply', () => {
  const first = ['h3e3', 'h10g8', 'h1g3', 'i10h10'];
  const transposition = ['h1g3', 'h10g8', 'h3e3', 'i10h10'];
  const answer = 'i1h1';
  const reply = 'b10c8';
  const previous = steps(first);
  const next = steps([...first, answer, reply], 'wxf');
  assert.equal(continuesLine(previous, answer, next), true);
  assert.equal(continuesLine(steps(transposition), answer, next), false);
  assert.equal(continuesLine(previous, 'c4c5', next), false);
  assert.equal(continuesLine(previous, answer, steps([...first, answer])), false);
  assert.equal(continuesLine(previous, answer, steps([...first, answer, reply, 'c4c5'])), false);
});

test('advancing feedback already includes the answer and needs just the opponent reply', () => {
  const feedback = steps(['h3e3']);
  assert.equal(continuesLine(feedback, undefined, steps(['h3e3', 'h10g8'])), true);
  assert.equal(continuesLine(feedback, undefined, steps(['b3e3', 'h10g8'])), false);
  assert.equal(continuesLine(feedback, undefined, steps(['h3e3', 'h10g8', 'h1g3'])), false);
});

test('opening a repertoire gap follows the selected line without playing the parent move', () => {
  const selected: string[] = [];
  const gap = { moves: 'h3e3 h10g8 h1g3', label: 'H2+3', frequency: '12%' };
  const branch = showBranch(
    {
      here: { moves: 'h3e3', label: 'C2=5' },
      orders: [],
      rows: {
        h10g8: { rejoins: true, progress: { percent: 0, caption: 'Missing replies', gaps: [gap] } },
      },
      coverage: 'Coverage',
      transposition: 'Move order',
      shared: 'Also reached by',
      rejoin: 'Rejoins',
      back: 'Back',
      help: 'Choose a reply',
    },
    'h10g8',
    moves => selected.push(moves),
    false,
  );
  const row = document.createElement('div');
  row.append(branch);
  row.onclick = () => selected.push('h10g8');
  const expand = row.querySelector<HTMLButtonElement>('[data-gaps="h10g8"]')!;
  const list = row.querySelector<HTMLElement>('.ot-gap-list')!;
  assert.equal(list.hidden, true);
  assert.equal(expand.getAttribute('aria-expanded'), 'false');
  expand.click();
  assert.equal(list.hidden, false);
  assert.equal(expand.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(selected, []);
  list.querySelector('button')!.click();
  assert.deepEqual(selected, [gap.moves]);
  expand.click();
  assert.equal(list.hidden, true);
  assert.equal(expand.getAttribute('aria-expanded'), 'false');
});
