import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { GameData } from '../src/game';
import status, { gameWinnerText, statusOf } from '../src/game/view/status';

for (const [variant, fen] of [
  ['xiangqi', '4k4/9/9/9/9/9/9/9/9/2BAKAB2 w - - 100 125'],
  ['jieqi', '4k4/9/9/9/9/9/9/9/9/2BAKAB2 w - - 100 125'],
  ['minixiangqi', '3k3/7/7/7/7/7/2BKB2 w - - 100 125'],
]) {
  test(`${variant} draw status uses authoritative adjudication without chess-board inference`, () => {
    document.documentElement.lang = 'en';
    const data = {
      game: {
        variant: { key: variant },
        fen,
        turns: 247,
        status: { name: 'draw' },
        termination: 'no-attacking-material',
      },
    } as GameData;
    assert.equal(String(status(data)), 'site.adjudicationNoAttackingMaterial');
    data.game.termination = undefined;
    assert.equal(String(status(data)), 'site.draw');
  });
}

test('Xiangqi repetition, no-capture and move limits use their actual reasons', () => {
  document.documentElement.lang = 'en';
  assert.equal(
    String(statusOf({ status: 'draw', ply: 140, termination: 'no-capture' })),
    'site.adjudicationNoCapture',
  );
  assert.equal(
    String(statusOf({ status: 'draw', ply: 80, termination: 'repetition' })),
    'site.adjudicationRepetition',
  );
  assert.equal(
    String(statusOf({ status: 'draw', ply: 400, termination: 'move-limit' })),
    'site.adjudicationMoveLimit',
  );
});

test('stalemate is a win and agreement remains a distinct draw', () => {
  assert.equal(
    statusOf({ status: 'mate', winner: 'white', ply: 40, termination: 'stalemate' }),
    'site.adjudicationStalemate • site.whiteIsVictorious',
  );
  assert.equal(String(statusOf({ status: 'draw', ply: 40, drawOffers: [40] })), 'site.drawByMutualAgreement');
});

test('Banqi winners use seats and Janggi resignations identify the losing army', () => {
  const translations = Object.getOwnPropertyDescriptor(globalThis, 'i18n')!;
  Object.defineProperty(globalThis, 'i18n', {
    configurable: true,
    value: {
      site: {
        banqiFirstSeat: 'First player',
        banqiSecondSeat: 'Second player',
        janggiCho: 'Cho (blue)',
        janggiHan: 'Han (red)',
        banqiWinner: (side: string) => `${side} wins`,
        sideResigned: (side: string) => `${side} resigned`,
      },
    },
  });
  try {
    assert.equal(gameWinnerText('banqi', true), 'First player wins');
    assert.equal(gameWinnerText('banqi', false), 'Second player wins');
    for (const [winner, expected] of [
      ['black', 'Cho (blue) resigned · Han (red) wins'],
      ['white', 'Han (red) resigned · Cho (blue) wins'],
    ]) {
      const data = { game: { variant: { key: 'janggi' }, status: { name: 'resign' }, winner } } as GameData;
      assert.equal(status(data), expected);
    }
  } finally {
    Object.defineProperty(globalThis, 'i18n', translations);
  }
});
test('automatic aborts follow the current turn while explicit aborts name the player', () => {
  for (const ply of [0, 2, 246]) assert.equal(statusOf({ status: 'aborted', ply }), 'site.whiteDidntMove');
  for (const ply of [1, 3, 247]) assert.equal(statusOf({ status: 'aborted', ply }), 'site.blackDidntMove');
  assert.equal(statusOf({ status: 'aborted', ply: 4, abortedBy: 'black' }), 'site.blackAborted');
  assert.equal(statusOf({ status: 'aborted', ply: 3, abortedBy: 'white' }), 'site.whiteAborted');
});
