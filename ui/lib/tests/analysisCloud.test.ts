import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AnalysisCloud } from '../src/ceval';
import { chessDbEvaluation } from '../src/ceval/chessDbScore';

const root = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
const afterPawn = root.replace('9/P1P1P1P1P', 'P8/2P1P1P1P').replace(' w ', ' b ');
const line = [{ fen: root }, { fen: afterPawn }];
const position = { initialFen: root, moves: ['a4a5'], ruleset: 'unrestricted-v1' as const };
const signal = () => new AbortController().signal;

test('cloud hits retain history, provide immediate arrow lines, and reuse cached positions', async t => {
  const requests: object[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    requests.push(JSON.parse(init!.body as string));
    return Response.json({
      sourceUrl: 'CDB',
      moves: [{ move: 'a7a6', notation: 'P9+1', score: 25, note: '' }],
    });
  });
  const cloud = new AnalysisCloud();
  const result = await cloud.get(position, line, signal());
  assert.equal(result?.available, true);
  assert.deepEqual(result?.moves[0].pvMoves, ['a7a6']);
  assert.equal(await cloud.get(position, line, signal()), result);
  assert.deepEqual(requests, [{ ...position, metric: 'dtm', endgame: false }]);
  await cloud.get({ ...position, moves: [] }, line.slice(0, 1), signal());
  await cloud.get({ ...position, ruleset: 'tiantian-v1' }, line, signal());
  assert.equal(requests.length, 3);
});

test('cache misses allow local analysis without repeating the cloud request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ sourceUrl: 'CDB', moves: [] }),
  );
  const cloud = new AnalysisCloud();
  assert.equal((await cloud.get(position, line, signal()))?.available, false);
  assert.equal((await cloud.get(position, line, signal()))?.available, false);
  assert.equal(fetch.mock.callCount(), 1);
});

test('failed and cancelled lookups do not poison the cache', async t => {
  let fail = true;
  t.mock.method(globalThis, 'fetch', async () => {
    if (fail) throw new Error('offline');
    return Response.json({ sourceUrl: 'CDB', moves: [] });
  });
  const cloud = new AnalysisCloud();
  assert.equal(await cloud.get(position, line, signal()), undefined);
  fail = false;
  const controller = new AbortController();
  controller.abort();
  assert.equal(await cloud.get(position, line, controller.signal), undefined);
  assert.equal((await cloud.get(position, line, signal()))?.available, false);
});

test('ChessDB converts DTM plies, encoded mates, draws and mover-relative scores', () => {
  assert.deepEqual(chessDbEvaluation({ score: 29993, outcome: 'win', dtm: 7 }, 'board w'), { redMate: 4 });
  assert.deepEqual(chessDbEvaluation({ score: -29994, outcome: 'loss', dtm: 6 }, 'board b'), { redMate: 3 });
  assert.deepEqual(chessDbEvaluation({ score: 29999 }, 'board b'), { redMate: -1 });
  assert.deepEqual(chessDbEvaluation({ score: 42 }, 'board b'), { redCp: -42 });
  assert.deepEqual(chessDbEvaluation({ outcome: 'draw', dtm: 0 }, 'board b'), { redCp: 0 });
  assert.equal(chessDbEvaluation({}, 'board w'), undefined);
});

test('a repeated branch or a top move returning to an earlier position defers to the history-aware engine', async t => {
  const redHorse = root.replace('RNBAKABNR', 'RNBAKAB1R').replace('1C5C1/9/R', '1C4NC1/9/R');
  const horsesOut = redHorse.replace('rnbakabnr', 'rnbakab1r').replace('1c5c1', '1c4nc1');
  const blackHorse = horsesOut
    .replace('RNBAKAB1R', 'RNBAKABNR')
    .replace('1C4NC1', '1C5C1')
    .replace(' w ', ' b ');
  const branch = [root, redHorse.replace(' w ', ' b '), horsesOut, blackHorse].map(fen => ({ fen }));
  const moves = ['h1g3', 'h10g8', 'g3h1'];
  const fetch = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      sourceUrl: 'CDB',
      moves: [
        { move: 'g8h10', score: 60, notation: 'h7-8', note: '' },
        { move: 'a7a6', score: 20, notation: 'p1+1', note: '' },
      ],
    }),
  );
  const cloud = new AnalysisCloud();
  const declined = await cloud.get({ ...position, moves }, branch, signal());
  assert.equal(declined?.available, false);
  assert.equal(await cloud.get({ ...position, moves }, branch, signal()), declined);
  const repeated = [...branch, { fen: root.replace('0 1', '4 3') }, { fen: afterPawn }];
  assert.equal(
    await cloud.get({ ...position, moves: [...moves, 'g8h10', 'a4a5'] }, repeated, signal()),
    undefined,
  );
  assert.equal(fetch.mock.callCount(), 1);
  // A different starting position has the same board but no cycle to close.
  assert.equal(
    (await cloud.get({ ...position, initialFen: blackHorse, moves: [] }, [{ fen: blackHorse }], signal()))
      ?.available,
    true,
  );
});
