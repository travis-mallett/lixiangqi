import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RectangularBoardView } from '../src/renderer/rectangular';

test('Janggi live clicks require Ctrl; analysis accepts a double click; illegal passes stay blocked', () => {
  let moves = 0;
  let legal = true;
  const board = Object.assign(Object.create(RectangularBoardView.prototype), {
    definition: { id: 'janggi' },
    interaction: { mode: 'play', doubleClickPass: false, onMove: () => moves++ },
    allowsMove: () => legal,
    cancelInput: () => {},
  });
  assert.equal(board.handleSameSquare('e2', false), false);
  assert.equal(board.handleSameSquare('e2', false), false);
  assert.equal(moves, 0);
  assert.equal(board.handleSameSquare('e2', true), true);
  assert.equal(moves, 1);
  board.interaction.doubleClickPass = true;
  assert.equal(board.handleSameSquare('e2', false), false);
  assert.equal(board.handleSameSquare('e2', false), true);
  assert.equal(moves, 2);
  board.lastPassClick = { at: 'e2', time: performance.now() - 501 };
  assert.equal(board.handleSameSquare('e2', false), false);
  legal = false;
  assert.equal(board.handleSameSquare('e2', true), false);
  assert.equal(board.handleSameSquare('e2', false), false);
  assert.equal(moves, 2);
});
