import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';
import type { EngineAnalysis } from 'lib/ceval/engines/pikafishProtocol';

import { evaluateAlternative } from '../src/alternative';

mock.module(new URL('../../lib/src/bigFileStorage.ts', import.meta.url).href, {
  namedExports: { bigFileStorage: () => ({ get: async () => new Uint8Array(1) }) },
});
const { default: PuzzleEngine } = await import('../src/xiangqiPuzzleEngine');

// 7Zi0d after Black's i4e4. Keep just the two competing Red replies.
// Any positive starting advantage for Black is lost if Red is ahead.
const history = {
  initialFen: '4k4/9/9/p7p/4P1C2/P8/2n5c/3CBK3/4A4/3A2B2 b - - 7 44',
  moves: ['i4e4'],
  ruleset: 'unrestricted-v1',
};
const position = {
  fen: '4k4/9/9/p7p/4P1C2/P8/2n1c4/3CBK3/4A4/3A2B2 w - - 8 45',
  ply: 88,
  turn: 'red' as const,
  legalMoves: ['d3d7', 'g6g7'],
  check: false,
  gameResult: '*',
};
const objective = {
  player: 'black' as const,
  mate: false,
  startingCp: 1,
  allowance: 3,
  startingMaterial: 0,
  targetMaterial: 1,
  targetPosition: '',
};

test('7Zi0d grades the verified final reply after showing depth and rejects mismatched evidence', async t => {
  // Replay UCI messages deterministically through the browser engine, protocol,
  // puzzle queue and adjudicator. Mock only the native worker and rules service.
  const commands: string[] = [];
  const worker = {
    listen: (_line: string) => {},
    uci(command: string) {
      commands.push(command);
      if (command === 'uci') queueMicrotask(() => worker.listen('uciok'));
      if (command === 'isready') queueMicrotask(() => worker.listen('readyok'));
    },
    getRecommendedNnue: () => 'test.nnue',
    setNnueBuffer() {},
  };
  Object.assign(globalThis, { crossOriginIsolated: true, puzzleWorker: worker });
  t.mock.method(
    site.asset,
    'url',
    () => 'data:text/javascript,export default async () => globalThis.puzzleWorker',
  );
  const verified = defer<Response>();
  const referee = t.mock.method(globalThis, 'fetch', () => verified.promise);
  const engine = new PuzzleEngine();
  t.after(() => {
    engine.destroy();
    Reflect.deleteProperty(globalThis, 'puzzleWorker');
    Reflect.deleteProperty(globalThis, 'crossOriginIsolated');
  });
  await engine.prepare();

  const progress: EngineAnalysis[] = [];
  const check = () =>
    evaluateAlternative(
      engine,
      objective,
      position,
      1,
      history,
      () => true,
      info => progress.push(info),
    );
  const checking = check();
  await setImmediate();
  assert.ok(commands.includes('position fen ' + history.initialFen + ' moves i3e3'));
  assert.match(commands.at(-1)!, /^go movetime 1000 .*searchmoves d2d6 g5g6$/);
  worker.listen('info depth 16 score cp 160 nodes 292947 time 326 pv d2d6 c3a4');
  assert.equal(progress.length, 1);
  assert.equal(progress[0].depth, 16);
  assert.deepEqual(progress[0].score, {});
  assert.deepEqual(progress[0].lines, []);
  assert.equal(progress[0].bestMove, undefined);
  // A different worker wins at a shallower completed depth. A speculative
  // bound at a deeper iteration must never replace that exact evaluation.
  worker.listen('info depth 15 score cp 153 nodes 490562 time 991 pv g5g6');
  worker.listen('info depth 17 score cp -50 upperbound nodes 494919 time 995 pv d2d6');
  assert.equal(referee.mock.callCount(), 0);
  worker.listen('bestmove g5g6 ponder c3a4');
  await setImmediate();
  assert.equal(referee.mock.callCount(), 1);
  const [url, init] = referee.mock.calls[0].arguments;
  assert.equal(url, '/api/analysis/variation');
  assert.deepEqual(JSON.parse(String(init!.body)), { ...history, variation: ['g6g7'] });
  verified.resolve(
    Response.json({
      moves: [
        {
          move: 'g6g7',
          state: {
            fen: '4k4/9/9/p5C1p/4P4/P8/2n1c4/3CBK3/4A4/3A2B2 b - - 9 45',
          },
        },
      ],
    }),
  );
  const result = await checking;
  assert.ok(result);
  assert.deepEqual(result.decision, { result: 'fail', reason: 'advantageLost' });
  assert.equal(result.evaluation.depth, 15);
  assert.equal(result.evaluation.score.redCp, 153);
  assert.equal(result.evaluation.bestMove, 'g6g7');
  assert.deepEqual(
    result.evaluation.replayed?.map(step => step.move),
    ['g6g7'],
  );
  assert.equal(referee.mock.callCount(), 1);

  // If a later search lacks a matching exact line, neither the old verified
  // reply nor the current progress score may be used to grade the player.
  const unscored = assert.rejects(check(), /no usable puzzle score/);
  await setImmediate();
  worker.listen('info depth 16 score cp 160 nodes 292947 time 326 pv d2d6 c3a4');
  worker.listen('bestmove g5g6 ponder c3a4');
  await unscored;
  assert.equal(referee.mock.callCount(), 1);
});
