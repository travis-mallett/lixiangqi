import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boardPresentation, type BoardPosition, type VisiblePiece } from '../src';
import { JungleMotion } from '../src/motion/jungle';

const piece = (participant: 'red' | 'black', role: string): VisiblePiece => ({
  face: 'up',
  participant,
  role,
});

const position = (
  pieces: Record<string, VisiblePiece>,
  active: 'red' | 'black',
  lastMove?: readonly [string, string],
): BoardPosition => ({
  board: 'jungle',
  pieces: new Map(Object.entries(pieces)),
  active,
  lastMove,
});

function makeRoot(board = 'jungle-bamboo', pieceSet = 'jungle-portraits', animalCalls = true): HTMLElement {
  const root = document.createElement('div');
  root.dataset.board = board;
  root.dataset.pieceSet = pieceSet;
  root.dataset.animalCalls = String(animalCalls);
  root.append(document.createElement('cg-board'));
  return root;
}

test('JungleMotion plays selection, additive water/jump moves, backward moves, capture + animal, and den win/lose cues', () => {
  const played: string[][] = [];
  const root = makeRoot();
  const motion = new JungleMotion(root, {
    assetUrl: p => `/assets/${p}`,
    jungleSound: (...names) => played.push(names),
    reducedMotion: () => true,
  });
  const presentation = boardPresentation('interactive', 'red');

  // Selection plays animal role
  motion.selected(piece('red', 'wolf'), presentation);
  assert.deepEqual(played, [['wolf']]);

  // Normal land move plays 'move' (Bamboo hit)
  played.length = 0;
  motion.display(position({ a1: piece('red', 'tiger'), g9: piece('black', 'lion') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ a2: piece('red', 'tiger'), g9: piece('black', 'lion') }, 'black', ['a1', 'a2']), {
    kind: 'forward',
  });
  assert.equal(motion.present({ kind: 'forward', effects: [] }, presentation, 'red'), true);
  assert.deepEqual(played, [['move']]);

  // Backward navigation on Bamboo Creek plays 'move' (Bamboo hit) and suppresses default site move sound
  played.length = 0;
  motion.display(position({ a1: piece('red', 'tiger'), g9: piece('black', 'lion') }, 'red'), {
    kind: 'backward',
  });
  assert.equal(motion.present({ kind: 'backward', effects: [] }, presentation, 'red'), true);
  assert.deepEqual(played, [['move']]);

  // Rat water transitions layer move + water-enter / water-swim / water-exit simultaneously
  played.length = 0;
  motion.display(position({ b3: piece('red', 'rat') }, 'red'), { kind: 'initial' });
  motion.display(position({ b4: piece('red', 'rat') }, 'black', ['b3', 'b4']), { kind: 'forward' });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  motion.display(position({ b5: piece('red', 'rat') }, 'red', ['b4', 'b5']), { kind: 'forward' });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  motion.display(position({ a5: piece('red', 'rat') }, 'black', ['b5', 'a5']), { kind: 'forward' });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  assert.deepEqual(played, [
    ['move', 'water-enter'],
    ['move', 'water-swim'],
    ['move', 'water-exit'],
  ]);

  // Big-cat river jumps (both horizontal 2-water and vertical 3-water) layer move + jump simultaneously
  played.length = 0;
  motion.display(position({ a4: piece('red', 'lion'), b3: piece('black', 'tiger') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ d4: piece('red', 'lion'), b3: piece('black', 'tiger') }, 'black', ['a4', 'd4']), {
    kind: 'forward',
  });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  motion.display(position({ d4: piece('red', 'lion'), b7: piece('black', 'tiger') }, 'red', ['b3', 'b7']), {
    kind: 'forward',
  });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  assert.deepEqual(played, [
    ['move', 'jump'],
    ['move', 'jump'],
  ]);

  // Capture plays capture poof and captured animal's capture sound together
  played.length = 0;
  motion.display(position({ a2: piece('red', 'tiger'), a3: piece('black', 'dog') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ a3: piece('red', 'tiger') }, 'black', ['a2', 'a3']), {
    kind: 'forward',
  });
  assert.equal(motion.present({ kind: 'forward', effects: ['capture'] }, presentation, 'red'), true);
  assert.deepEqual(played, [['capture', 'dog-capture']]);

  // Leap capture layers capture + jump + captured animal
  played.length = 0;
  motion.display(position({ b3: piece('red', 'tiger'), b7: piece('black', 'dog') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ b7: piece('red', 'tiger') }, 'black', ['b3', 'b7']), {
    kind: 'forward',
  });
  assert.equal(motion.present({ kind: 'forward', effects: ['capture'] }, presentation, 'red'), true);
  assert.deepEqual(played, [['capture', 'jump', 'dog-capture']]);

  // Capture with animalCalls disabled plays only capture poof
  played.length = 0;
  root.dataset.animalCalls = 'false';
  motion.display(position({ a2: piece('red', 'cat'), a3: piece('black', 'rat') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ a3: piece('red', 'cat') }, 'black', ['a2', 'a3']), {
    kind: 'forward',
  });
  assert.equal(motion.present({ kind: 'forward', effects: ['capture'] }, presentation, 'red'), true);
  assert.deepEqual(played, [['capture']]);
  root.dataset.animalCalls = 'true';

  // Den occupation by active player plays 'den-win' even if board perspective is flipped
  played.length = 0;
  motion.display(position({ d8: piece('red', 'rat') }, 'red'), { kind: 'initial' });
  motion.display(position({ d9: piece('red', 'rat') }, 'black', ['d8', 'd9']), { kind: 'forward' });
  const flipped = boardPresentation('interactive', 'black');
  assert.equal(motion.present({ kind: 'forward', effects: [] }, flipped, 'red'), true);
  assert.deepEqual(played, [['den-win']]);

  // Den occupation by opponent plays 'den-lose'
  played.length = 0;
  motion.display(position({ d2: piece('black', 'rat') }, 'black'), { kind: 'initial' });
  motion.display(position({ d1: piece('black', 'rat') }, 'red', ['d2', 'd1']), { kind: 'forward' });
  assert.equal(motion.present({ kind: 'forward', effects: [] }, presentation, 'red'), true);
  assert.deepEqual(played, [['den-lose']]);

  // Trap triggers net
  played.length = 0;
  motion.display(position({ c8: piece('red', 'cat') }, 'red'), { kind: 'initial' });
  motion.display(position({ c9: piece('red', 'cat') }, 'black', ['c8', 'c9']), { kind: 'forward' });
  motion.present({ kind: 'forward', effects: [] }, presentation, 'red');
  assert.deepEqual(played, [['net']]);
});

test('JungleMotion plays captured animal call on non-bamboo boards when animalCalls is enabled without suppressing board feedback', () => {
  const played: string[][] = [];
  const root = makeRoot('jungle-traditional', 'jungle-characters', true);
  const motion = new JungleMotion(root, {
    assetUrl: p => `/assets/${p}`,
    jungleSound: (...names) => played.push(names),
    reducedMotion: () => true,
  });
  const presentation = boardPresentation('interactive', 'red');

  motion.display(position({ a2: piece('red', 'lion'), a3: piece('black', 'cat') }, 'red'), {
    kind: 'initial',
  });
  motion.display(position({ a3: piece('red', 'lion') }, 'black', ['a2', 'a3']), {
    kind: 'forward',
  });
  assert.equal(motion.present({ kind: 'forward', effects: ['capture'] }, presentation, 'red'), false);
  assert.deepEqual(played, [['cat-capture']]);

  // Backward navigation on non-bamboo falls through to BoardFeedback
  assert.equal(motion.present({ kind: 'backward', effects: [] }, presentation, 'red'), false);
});
