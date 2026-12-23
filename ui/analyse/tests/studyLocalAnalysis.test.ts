import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { TreeNode } from 'lib/tree/types';

import { LocalAnalysisRun, collectAnalysisTargets } from '../src/evalChart/localAnalysisRun';

function makeBranchingTree(): TreeNode {
  const endMain = {
    id: 'i10i9',
    ply: 2,
    fen: 'end-main',
    uci: 'i10i9',
    children: [],
    state: { variant: 'xiangqi', legalMoves: [] },
    outcome: () => ({ winner: 'black' as const }),
  };
  const varLeaf = {
    id: 'a1a2',
    ply: 3,
    fen: 'var-leaf',
    uci: 'a1a2',
    children: [],
    state: { variant: 'xiangqi', legalMoves: ['b10c8'] },
    outcome: () => undefined,
  };
  const varStart = {
    id: 'a10a9',
    ply: 2,
    fen: 'var-start',
    uci: 'a10a9',
    children: [varLeaf],
    state: { variant: 'xiangqi', legalMoves: ['a1a2'] },
    outcome: () => undefined,
  };
  const compStub = {
    id: 'b10c8',
    ply: 2,
    fen: 'comp-stub',
    uci: 'b10c8',
    comp: true,
    children: [],
    state: { variant: 'xiangqi', legalMoves: [] },
    outcome: () => undefined,
  };
  const ply1 = {
    id: 'i1i2',
    ply: 1,
    fen: 'after',
    uci: 'i1i2',
    children: [endMain, varStart, compStub],
    state: { variant: 'xiangqi', legalMoves: ['i10i9', 'a10a9'] },
    outcome: () => undefined,
  };
  return {
    id: '',
    ply: 0,
    fen: 'root',
    children: [ply1],
    state: { variant: 'xiangqi', legalMoves: ['i1i2'] },
    outcome: () => undefined,
  } as unknown as TreeNode;
}

test('collectAnalysisTargets collects mainline, currentLine, and all user variations while skipping comp stubs', () => {
  const root = makeBranchingTree();

  const mainTargets = collectAnalysisTargets(root, 'mainline', 'i1i2/a10a9');
  assert.deepEqual(
    mainTargets.map(t => t.path),
    ['', 'i1i2', 'i1i2/i10i9'],
  );

  const currentTargets = collectAnalysisTargets(root, 'currentLine', 'i1i2/a10a9');
  assert.deepEqual(
    currentTargets.map(t => t.path),
    ['', 'i1i2', 'i1i2/a10a9'],
  );

  const allTargets = collectAnalysisTargets(root, 'all', '');
  assert.deepEqual(
    allTargets.map(t => t.path),
    ['', 'i1i2', 'i1i2/i10i9', 'i1i2/a10a9', 'i1i2/a10a9/a1a2'],
  );
  assert.deepEqual(allTargets[4].moves, ['i1i2', 'a10a9', 'a1a2']);
});

test('chapter analysis uses browser searches, complete history, red scores, live callbacks and terminal outcomes', async () => {
  const histories: unknown[] = [];
  const streamedPaths: string[] = [];
  let destroyed = 0;
  const run = new LocalAnalysisRun(() => ({
    prepare: async () => {},
    destroy: () => {
      destroyed++;
    },
    start: work => {
      histories.push(work.history);
      work.emit(
        {
          engine: 'Pikafish',
          depth: 15,
          nodes: 100,
          nps: 100,
          timeMs: 1500,
          score: { redCp: histories.length * 10 },
          lines: [],
        },
        true,
      );
    },
  }));
  const targets = collectAnalysisTargets(makeBranchingTree(), 'mainline', '');
  const batch = await run.run(targets, 'tiantian-v1', () => {}, {
    onEvaluation: target => streamedPaths.push(target.path),
  });
  assert.deepEqual(histories, [
    { initialFen: 'root', ruleset: 'tiantian-v1', moves: [] },
    { initialFen: 'root', ruleset: 'tiantian-v1', moves: ['i1i2'] },
  ]);
  assert.deepEqual(
    batch.nodes.map(n => n.path),
    ['', 'i1i2', 'i1i2/i10i9'],
  );
  assert.deepEqual(streamedPaths, ['', 'i1i2', 'i1i2/i10i9']);
  assert.deepEqual(
    batch.nodes.map(n => n.evaluation.cp ?? n.evaluation.mate),
    [10, 20, -1],
  );
  assert.equal(destroyed, 1);
});

test('cancelling a chapter search rejects promptly and releases the browser engine', async () => {
  let started!: () => void;
  const ready = new Promise<void>(resolve => {
    started = resolve;
  });
  let destroyed = 0;
  const run = new LocalAnalysisRun(() => ({
    prepare: async () => {},
    start: () => started(),
    destroy: () => {
      destroyed++;
    },
  }));
  const targets = collectAnalysisTargets(makeBranchingTree(), 'mainline', '');
  const result = run.run(targets, 'tiantian-v1', () => {});
  await ready;
  run.cancel();
  await assert.rejects(result, /Cancelled/);
  assert.ok(destroyed > 0);
});

test('engine errors fail the run instead of leaving an indefinite loading state', async () => {
  const run = new LocalAnalysisRun(status => ({
    prepare: async () => {},
    destroy: () => {},
    start: () => status({ state: 'error', error: 'Network unavailable' }),
  }));
  const targets = collectAnalysisTargets(makeBranchingTree(), 'mainline', '');
  await assert.rejects(
    run.run(targets, 'tiantian-v1', () => {}),
    /Network unavailable/,
  );
});

test('Jieqi chapter analysis passes observation, caps threads to 1, and trims principal variation to 1 root move', async () => {
  const seenVariants: string[] = [];
  const seenThreads: number[] = [];
  const seenObservations: unknown[] = [];
  const jieqiChild = {
    id: 'a4a5~chariot',
    ply: 1,
    fen: 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/R8/2X1X1X1X/1X5X1/9/XXXXKXXXX b j - 1 1',
    uci: 'a4a5',
    children: [],
    state: {
      variant: 'jieqi',
      fen: 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/R8/2X1X1X1X/1X5X1/9/XXXXKXXXX b j - 1 1',
      legalMoves: ['a7a6', 'e10e9'],
      reveal: 'chariot',
      captures: [],
    },
    outcome: () => undefined,
  };
  const jieqiRoot = {
    id: '',
    ply: 0,
    fen: 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w j - 0 1',
    children: [jieqiChild],
    state: {
      variant: 'jieqi',
      fen: 'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w j - 0 1',
      legalMoves: ['a4a5', 'e1e2'],
      captures: [],
    },
    outcome: () => undefined,
  } as unknown as TreeNode;

  const run = new LocalAnalysisRun((_status, options, variant) => {
    seenVariants.push(variant ?? 'xiangqi');
    seenThreads.push(options.threads);
    return {
      prepare: async () => {},
      destroy: () => {},
      start: work => {
        seenObservations.push(work.observation);
        work.emit(
          {
            engine: 'AB-JChess',
            depth: 8,
            nodes: 500,
            nps: 500,
            timeMs: 300,
            score: { redCp: 35 },
            lines: [
              {
                multipv: 1,
                depth: 8,
                seldepth: 8,
                score: { redCp: 35 },
                pvMoves: ['a4a5', 'a7a6', 'a5a6'],
                wxfMoves: [],
              },
            ],
          },
          true,
        );
      },
    };
  });

  const targets = collectAnalysisTargets(jieqiRoot, 'all', '');
  assert.deepEqual(
    targets.map(t => t.path),
    ['', 'a4a5~chariot'],
  );
  const batch = await run.run(targets, 'jieqi-v1', () => {}, { threads: 4 });
  assert.deepEqual(seenVariants, ['jieqi']);
  assert.deepEqual(seenThreads, [1]);
  assert.equal(seenObservations.length, 2);
  assert.ok(seenObservations.every(Boolean));
  assert.deepEqual(
    batch.nodes.map(n => n.evaluation.variation),
    [['a4a5'], ['a4a5']],
  );
});
