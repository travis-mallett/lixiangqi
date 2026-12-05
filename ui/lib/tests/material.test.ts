import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatJanggiPoints, JANGGI_START_FEN, janggiPointsFromFen } from '../src/game/janggi';
import { getMaterialDiff, getScore, xiangqiMaterialScore } from '../src/game/material';
import { renderJanggiPointsDiffs } from '../src/game/view/material';
import { XIANGQI_START_FEN } from '../src/game/xiangqi';

test('material comparison reads all ten ranks and balances the complete Xiangqi starting position', () => {
  const material = getMaterialDiff(XIANGQI_START_FEN);
  assert.equal(getScore(material), 0);
  assert.ok(Object.values(material).every(side => Object.values(side).every(count => count === 0)));
});

test('material comparison includes advisors and cannons and reverses the player perspective', () => {
  const fen = '4k4/9/9/9/9/9/9/1C7/9/3AK4 w - - 0 1';
  const material = getMaterialDiff(fen);
  assert.equal(material.red.advisor, 1);
  assert.equal(material.red.cannon, 1);
  assert.equal(material.red.general, 0);
  assert.equal(xiangqiMaterialScore(fen, 'red'), 6.5);
  assert.equal(xiangqiMaterialScore(fen, 'black'), -6.5);
});

test('Janggi points count all tournament piece values and award 1.5 deom to Han', () => {
  assert.deepEqual(janggiPointsFromFen(JANGGI_START_FEN), { cho: 72, han: 73.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/4K4 w janggi - 0 1'), { cho: 0, han: 1.5 });

  // Individual piece weights: R=13, C=7, N=5, B=3, A=3, P=2, K=0.
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/R3K4 w janggi - 0 1'), { cho: 13, han: 1.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/C3K4 w janggi - 0 1'), { cho: 7, han: 1.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/N3K4 w janggi - 0 1'), { cho: 5, han: 1.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/B3K4 w janggi - 0 1'), { cho: 3, han: 1.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/A3K4 w janggi - 0 1'), { cho: 3, han: 1.5 });
  assert.deepEqual(janggiPointsFromFen('4k4/9/9/9/9/9/9/9/9/P3K4 w janggi - 0 1'), { cho: 2, han: 1.5 });

  // Midgame / endgame totals match PyChess display (e.g. Han down 2 pawns = 69.5, Cho R+N+B+A = 24).
  const midgame = 'rnba1abnr/4k4/1c5c1/p1p1p4/9/9/9/9/4K4/RNBA5 w janggi - 0 23';
  const points = janggiPointsFromFen(midgame);
  assert.deepEqual(points, { cho: 24, han: 69.5 });
  assert.equal(formatJanggiPoints(points.cho), '24');
  assert.equal(formatJanggiPoints(points.han), '69.5');

  const [topRedBottom, bottomRedBottom] = renderJanggiPointsDiffs('red', midgame);
  assert.match(topRedBottom.sel!, /material-top.*janggi-points--han/);
  assert.equal((topRedBottom.children![0] as { text?: string }).text, '69.5');
  assert.match(bottomRedBottom.sel!, /material-bottom.*janggi-points--cho/);
  assert.equal((bottomRedBottom.children![0] as { text?: string }).text, '24');

  const [topBlackBottom, bottomBlackBottom] = renderJanggiPointsDiffs('black', midgame);
  assert.match(topBlackBottom.sel!, /material-top.*janggi-points--cho/);
  assert.equal((topBlackBottom.children![0] as { text?: string }).text, '24');
  assert.match(bottomBlackBottom.sel!, /material-bottom.*janggi-points--han/);
  assert.equal((bottomBlackBottom.children![0] as { text?: string }).text, '69.5');
});
