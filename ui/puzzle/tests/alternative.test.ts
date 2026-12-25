import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { EngineAnalysis } from 'lib/ceval/engines/pikafishProtocol';
import { replayXiangqiVariation } from 'lib/game/xiangqiNotation';

import { evaluateAlternative } from '../src/alternative.ts';
import type { PuzzleObjective } from '../src/xiangqiAdjudication.ts';
import type XiangqiPuzzleEngine from '../src/xiangqiPuzzleEngine.ts';

const state = {
  fen: '4k4/9/9/9/4p4/9/R8/9/9/4K4 b - - 1 1',
  ply: 1,
  turn: 'black' as const,
  legalMoves: ['e10d10'],
  check: false,
  gameResult: '*',
};
const objective: PuzzleObjective = {
  mate: true,
  player: 'red',
  allowance: 9,
  startingCp: 800,
  startingMaterial: 0,
  targetMaterial: 1,
  targetPosition: '',
};
const history = { initialFen: 'initial', moves: ['a1a4'], ruleset: 'unrestricted-v1' };
const analysis = (depth: number, score = { redCp: 0 }): EngineAnalysis => ({
  engine: 'test',
  depth,
  nodes: 1,
  nps: 1,
  timeMs: 1,
  score,
  bestMove: 'e10d10',
  lines: [],
});

function engine(result: EngineAnalysis) {
  return {
    evaluator: {
      evaluate: async (fen: string, actual: typeof history) => {
        assert.equal(fen, state.fen);
        assert.deepEqual(actual, history);
        return result;
      },
    } as XiangqiPuzzleEngine,
  };
}

test('a final centipawn score is an exhausted search, not proof of an escape', async () => {
  const h = engine(analysis(15));
  const result = await evaluateAlternative(h.evaluator, objective, state, 1, history, () => true);
  assert.equal(result?.evaluation.depth, 15);
  assert.equal(result?.exhausted, true);
  assert.deepEqual(result?.decision, { result: 'fail', reason: 'noMateFound' });
});

test('missing evidence is unscored', async () => {
  const h = engine({ ...analysis(15), score: {} });
  await assert.rejects(
    evaluateAlternative(h.evaluator, objective, state, 1, history, () => true),
    /usable/,
  );
});

test('only a mate deviation on the unrestricted defender turn requests a bounded search', async () => {
  const requests: unknown[] = [];
  const evaluator = {
    evaluate: async (_fen: string, _branch: unknown, _progress: unknown, probe: unknown) => {
      requests.push(probe);
      return analysis(12);
    },
  } as unknown as XiangqiPuzzleEngine;
  const current = () => true;
  await evaluateAlternative(evaluator, objective, state, 3, history, current);
  await evaluateAlternative(evaluator, { ...objective, mate: false }, state, 3, history, current);
  await evaluateAlternative(evaluator, objective, state, 3, { ...history, ruleset: 'tiantian-v1' }, current);
  await evaluateAlternative(evaluator, objective, { ...state, turn: 'red' }, 3, history, current);
  const last = await evaluateAlternative(evaluator, objective, state, objective.allowance, history, current);
  assert.deepEqual(last?.decision, { result: 'fail', reason: 'moveAllowanceExceeded' });
  assert.equal(last?.exhausted, false);
  assert.deepEqual(requests, [
    { remaining: 6, legalMoves: state.legalMoves, startedAt: undefined },
    { legalMoves: state.legalMoves },
    { legalMoves: state.legalMoves },
    { legalMoves: state.legalMoves },
    { remaining: 0, legalMoves: state.legalMoves, startedAt: undefined },
  ]);
});

test('an escape needs a matching legal defense before a failure can be scored', async () => {
  const evaluation = { ...analysis(6), score: { noMate: 3 }, bestMove: 'e10f10' };
  const h = engine({
    ...evaluation,
    lines: [{ multipv: 1, depth: 6, score: evaluation.score, pvMoves: ['e10f10'], wxfMoves: [] }],
  });
  await assert.rejects(
    evaluateAlternative(h.evaluator, objective, state, 6, history, () => true),
    /legal escaping defense/,
  );
});

test('cancelled work is ignored', async () => {
  const h = engine(analysis(15));
  assert.equal(await evaluateAlternative(h.evaluator, objective, state, 1, history, () => false), undefined);
});

test('a newly found mate requires native validation before it is accepted', async t => {
  const pvMoves = ['e10d10', 'a4a5'];
  const rescued = {
    ...analysis(20),
    score: { redMate: 1 },
    lines: [
      {
        multipv: 1,
        depth: 20,
        seldepth: 22,
        score: { redMate: 1 },
        pvMoves,
        wxfMoves: [],
      },
    ],
  };
  const h = engine(rescued);
  const request = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    assert.deepEqual(JSON.parse(init!.body as string), {
      initialFen: history.initialFen,
      moves: history.moves,
      ruleset: history.ruleset,
      variation: pvMoves,
    });
    return new Response(
      JSON.stringify({
        moves: pvMoves.map((move, i) => ({ move, state: { ...state, gameResult: i === 1 ? '1-0' : '*' } })),
      }),
    );
  });
  await replayXiangqiVariation(history.initialFen, history.moves, history.ruleset, pvMoves);
  const result = await evaluateAlternative(h.evaluator, objective, state, 1, history, () => true);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(result?.decision.result, 'continue');
  assert.equal(result?.exhausted, false);
  assert.deepEqual(result?.continuation?.moves, pvMoves);
});
