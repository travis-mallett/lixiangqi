import { boardPresentation, createBoard, standardXiangqi, type BoardEffect } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import test from 'node:test';

import { xiangqiMoveEffects, xiangqiMoveSound } from 'lib/game/xiangqiSound';
import type { RulesState } from 'lib/tree/native';

test('native analysis states announce and animate mate without check or capture', t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('bytes'));
  const root = document.createElement('div');
  const cues: { move: boolean; effects: readonly BoardEffect[] }[] = [];
  const board = createBoard(root, {
    definition: standardXiangqi,
    position: { active: 'black', pieces: new Map() },
    presentation: boardPresentation('replay', 'red'),
    interaction: { mode: 'display' },
    services: { assetUrl: path => path, sound: cue => cues.push(cue) },
  });
  try {
    for (const variant of ['xiangqi', 'jieqi', 'minixiangqi', 'manchu', 'janggi'])
      for (const termination of ['checkmate', 'stalemate']) {
        board.presentTransition({
          kind: 'forward',
          effects: xiangqiMoveEffects({
            variant,
            fen: '',
            ply: 1,
            turn: 'black',
            legalMoves: [],
            capture: true,
            check: true,
            termination,
            gameResult: '1-0',
          }),
        });
        assert.deepEqual(cues.at(-1), { move: true, effects: ['checkmate'] });
        assert.equal(root.querySelectorAll('.xiangqi-board-animation').length, 1);
        assert.ok(root.querySelector('.xiangqi-board-animation--checkmate'));
        assert.equal(root.querySelector('.xiangqi-board-animation--check'), null);
      }
  } finally {
    board.destroy();
  }
});

test('Jungle terminal feedback preserves its appearance-specific contract', () => {
  const state: RulesState = {
    variant: 'jungle',
    fen: '',
    ply: 1,
    turn: 'black',
    legalMoves: [],
    check: false,
    termination: 'den-occupied',
    gameResult: '1-0',
  };
  assert.deepEqual(xiangqiMoveEffects(state, 'jungle-bamboo'), []);
  assert.deepEqual(xiangqiMoveEffects(state, 'jungle-traditional'), ['checkmate']);
});

test('stalemate and checkmate use identical mate cues; draws and adjudicated losses do not', () => {
  const state: RulesState = {
    fen: '',
    ply: 1,
    turn: 'black',
    legalMoves: [],
    check: false,
    gameResult: '1-0',
    immediateEnd: { ended: true, result: 1 },
  };
  assert.equal(xiangqiMoveSound(state).mate, true);
  for (const termination of ['checkmate', 'stalemate'])
    assert.equal(xiangqiMoveSound({ ...state, termination }).mate, true);
  for (const termination of ['forced-variation', 'no-capture', 'mutual-check'])
    assert.equal(xiangqiMoveSound({ ...state, check: true, termination }).mate, false);
  assert.equal(xiangqiMoveSound({ ...state, check: true, gameResult: '1/2-1/2' }).mate, false);
  assert.equal(xiangqiMoveSound({ ...state, legalMoves: ['a1a2'], check: true }).mate, false);
});

test('Banqi elimination and immobilization use the mate cue for either winner', () => {
  const state: RulesState = {
    variant: 'banqi',
    fen: '',
    ply: 12,
    turn: 'red',
    check: false,
    legalMoves: [],
    gameResult: '1-0',
  };
  for (const gameResult of ['1-0', '0-1'])
    for (const termination of ['elimination', 'immobilization'])
      assert.equal(xiangqiMoveSound({ ...state, gameResult, termination }).mate, true);
  for (const termination of ['noProgress', 'threefold-repetition'])
    assert.equal(xiangqiMoveSound({ ...state, gameResult: '1/2-1/2', termination }).mate, false);
});
