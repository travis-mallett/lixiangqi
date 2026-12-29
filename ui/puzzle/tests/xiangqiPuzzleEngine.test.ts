import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import type { RulesState } from 'xiangqi';

import type { PikafishStatus } from 'lib/ceval/engines/pikafishBrowser';
import { PikafishProtocol, type EngineAnalysis } from 'lib/ceval/engines/pikafishProtocol';

import type { XiangqiPuzzleEngineLike } from '../src/xiangqiPuzzleEngine.ts';
import { fixturePositions } from './positionFixtures.ts';

mock.module('lib/permalog', { namedExports: { log: () => Promise.resolve() } });
const {
  default: XiangqiPuzzleEngine,
  XIANGQI_PUZZLE_ENGINE_TIMEOUT_MS,
  puzzleEngineThreads,
} = await import('../src/xiangqiPuzzleEngine.ts');

const result = (redCp = 800): EngineAnalysis => ({
  engine: 'Pikafish',
  depth: 18,
  nodes: 1,
  nps: 1,
  timeMs: 1,
  score: { redCp },
  lines: [],
});
function harness(preparation = Promise.resolve()) {
  const work: Parameters<XiangqiPuzzleEngineLike['start']>[0][] = [];
  let status!: (status: PikafishStatus) => void;
  let created = 0,
    stopped = 0,
    destroyed = 0;
  const evaluator = new XiangqiPuzzleEngine(callback => {
    status = callback;
    created++;
    return {
      prepare: () => preparation,
      start: request => work.push(request),
      stop: () => {
        stopped++;
      },
      destroy: () => {
        destroyed++;
      },
    };
  });
  return {
    evaluator,
    work,
    status: (value: PikafishStatus) => status(value),
    counts: () => ({ created, stopped, destroyed }),
  };
}

test('engine is lazy, sequential, and uses identical fixed settings for each position', async () => {
  const h = harness();
  assert.equal(h.counts().created, 0);
  const first = h.evaluator.evaluate('first');
  const second = h.evaluator.evaluate('second');
  await setImmediate();
  assert.equal(h.work.length, 1);
  h.work[0].emit(result(), false);
  assert.equal(h.work.length, 1);
  h.work[0].emit(result(), true);
  assert.equal((await first).score.redCp, 800);
  await setImmediate();
  assert.equal(h.work.length, 2);
  h.work[1].emit(result(400), true);
  assert.equal((await second).score.redCp, 400);
  for (const request of h.work) {
    assert.ok('movetime' in request.search);
    assert.equal(request.search.movetime, 1000);
    assert.equal(request.search.extension, undefined);
    assert.equal(request.search.puzzleExact, undefined);
    assert.equal(request.multiPv, 1);
    assert.equal(request.threads, puzzleEngineThreads());
    assert.equal(request.hashSize, 16);
  }
  assert.equal(h.counts().created, 1);
  h.evaluator.destroy();
});

test('a tactical deviation uses the supplied legal root and validates only the final PV', async () => {
  const h = harness();
  const legalMoves = ['a2a3'];
  const pending = h.evaluator.evaluate('position', undefined, undefined, { legalMoves });
  legalMoves.length = 0;
  await setImmediate();
  const request = h.work[0];
  assert.deepEqual(request.legalMoves, ['a2a3']);
  assert.equal(request.validateFinalOnly, true);
  assert.ok('movetime' in request.search);
  assert.equal(request.search.movetime, 1000);
  assert.equal(request.search.puzzleMate, undefined);
  assert.equal(request.search.puzzleExact, true);
  request.emit(result(), true);
  await pending;
});

test('a bounded escape applies only to the submitted unrestricted mate and its actual allowance', async () => {
  const { evaluateAlternative } = await import('../src/alternative.ts');
  const commands: string[] = [];
  const protocol = new PikafishProtocol(undefined, undefined, {
    threads: puzzleEngineThreads(undefined, 3),
    hashSize: 16,
  });
  protocol.connected(cmd => commands.push(cmd));
  protocol.received('uciok');
  protocol.received('readyok');
  const evaluator = new XiangqiPuzzleEngine(() => ({
    prepare: () => Promise.resolve(),
    start: work => protocol.compute({ ...work, stopRequested: false }),
    stop: () => protocol.compute(),
    destroy: () => protocol.compute(),
  }));
  const state: RulesState = {
    fen: 'current b - - 1 31',
    turn: 'black',
    legalMoves: ['d9d10', 'f9f10'],
    check: false,
    gameResult: '*',
    ply: 2,
  };
  const history = { initialFen: 'root b - - 127 30', moves: ['c3c4', 'h8g10'], ruleset: 'unrestricted-v1' };
  const pending = evaluateAlternative(
    evaluator,
    {
      mate: true,
      player: 'red',
      allowance: 4,
      startingCp: 0,
      startingMaterial: 0,
      targetMaterial: 0,
      targetPosition: '',
    },
    state,
    1,
    history,
    () => true,
  );
  await setImmediate();
  assert.equal(commands.at(-2), 'position fen root b - - 0 30 moves c2c3 h7g9');
  assert.equal(commands.at(-1), 'go movetime 2000 puzzlemate 3 searchmoves d8d9 f8f9');
  assert.equal(history.initialFen, 'root b - - 127 30');
  protocol.received('info depth 17 nodes 50 time 2 score mate -2 pv f8f9 h6h9');
  protocol.received('info depth 6 nodes 200 time 4 score nomate 3 proved pv d8d9');
  protocol.received('bestmove d8d9');
  const answer = await pending;
  assert.equal(answer?.evaluation.bestMove, 'd9d10');
  assert.deepEqual(answer?.evaluation.score, { noMate: 3 });
  assert.equal(answer?.exhausted, false);
  assert.deepEqual(answer?.decision, { result: 'fail', reason: 'forcedMateLost' });
  assert.equal(commands.filter(cmd => cmd.startsWith('go ')).length, 1);
  evaluator.destroy();
});

test('a mate deadline includes input validation, preparation and queueing without a second go', async t => {
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const h = harness();
  const mate = { remaining: 6, legalMoves: ['a2a3'], startedAt: now };
  const first = h.evaluator.evaluate('current', undefined, undefined, mate);
  now += 127;
  await setImmediate();
  assert.deepEqual(h.work[0].search, { movetime: 1873, puzzleMate: 6 });
  const stalled = assert.rejects(h.evaluator.evaluate('late', undefined, undefined, mate), /deadline/);
  now += 1000;
  h.work[0].emit(result(-700), false);
  assert.equal(h.counts().stopped, 0);
  now += 500;
  h.work[0].emit(result(), true);
  await first;
  await stalled;
  assert.equal(h.work.length, 1);
  assert.equal(h.counts().created, 1);
  h.evaluator.destroy();
});

test('budget the final variation from move latency, excluding engine preparation and capping the reserve', async t => {
  let now = 200;
  t.mock.method(performance, 'now', () => now);
  const h = harness();
  for (const [inputMs, reserve] of [
    [0, 0],
    [45, 90],
    [250, 200],
    [800, 200],
  ]) {
    const pending = h.evaluator.evaluate('position', undefined, undefined, {
      remaining: 7,
      legalMoves: ['a2a3'],
      startedAt: now - inputMs,
    });
    now += 50;
    await setImmediate();
    const request = h.work.at(-1)!;
    assert.deepEqual(request.search, { movetime: 2000 - inputMs - 50 - reserve, puzzleMate: 7 });
    assert.equal(request.validateFinalOnly, true);
    request.emit(result(), true);
    await pending;
  }
  h.evaluator.destroy();
});

test('a spent allowance needs only a first-second defense and never sends puzzlemate zero', async t => {
  t.mock.method(performance, 'now', () => 500);
  const h = harness();
  for (const [inputMs, movetime] of [
    [50, 790],
    [250, 500],
  ]) {
    const pending = h.evaluator.evaluate('position', undefined, undefined, {
      remaining: 0,
      legalMoves: ['a2a3'],
      startedAt: 500 - inputMs,
    });
    await setImmediate();
    const request = h.work.at(-1)!;
    assert.deepEqual(request.search, { movetime, puzzleMate: undefined, puzzleExact: true });
    assert.deepEqual(request.legalMoves, ['a2a3']);
    assert.equal(request.validateFinalOnly, true);
    request.emit(result(), true);
    await pending;
  }
  h.evaluator.destroy();
});

test('progress belongs only to the active request and stops after cancellation or completion', async () => {
  const h = harness();
  const depths: number[] = [];
  const first = h.evaluator.evaluate('first', undefined, analysis => depths.push(analysis.depth));
  const rejected = assert.rejects(first, /cancelled/);
  await setImmediate();
  h.work[0].emit({ ...result(), depth: 3 }, false);
  assert.deepEqual(depths, [3]);
  h.evaluator.stop();
  await rejected;
  const second = h.evaluator.evaluate('second', undefined, analysis => depths.push(analysis.depth));
  await setImmediate();
  h.work[0].emit({ ...result(), depth: 30 }, false);
  h.work[1].emit({ ...result(), depth: 5 }, false);
  h.work[1].emit(result(), true);
  await second;
  h.work[1].emit({ ...result(), depth: 40 }, false);
  assert.deepEqual(depths, [3, 5]);
  h.evaluator.destroy();
});

test('queued searches preserve a snapshot of the complete move history', async () => {
  const h = harness();
  const first = h.evaluator.evaluate('first');
  const moves = ['h1g3', 'h10g8'];
  const second = h.evaluator.evaluate('current', { initialFen: 'root', moves });
  moves.push('a1a2');
  await setImmediate();
  h.work[0].emit(result(), true);
  await first;
  await setImmediate();
  assert.deepEqual(h.work[1].history, { initialFen: 'root', moves: ['h1g3', 'h10g8'] });
  assert.equal(h.work[1].fen, 'current');
  h.work[1].emit(result(), true);
  await second;
  h.evaluator.destroy();
});

test('cancellation rejects pending work and ignores late callbacks without tearing down the engine', async () => {
  const h = harness();
  const old = assert.rejects(h.evaluator.evaluate('old'), /cancelled/);
  const queued = assert.rejects(h.evaluator.evaluate('queued'), /cancelled/);
  await setImmediate();
  h.evaluator.stop();
  await Promise.all([old, queued]);
  const next = h.evaluator.evaluate('next');
  await setImmediate();
  h.work[0].emit(result(-999), true);
  h.work[1].emit(result(600), true);
  assert.equal((await next).score.redCp, 600);
  assert.equal(h.counts().created, 1);
  assert.equal(h.counts().destroyed, 0);
  h.evaluator.destroy();
});

test('a later engine error rejects current work and permits a fresh engine on retry', async () => {
  const h = harness();
  const first = h.evaluator.evaluate('first');
  await setImmediate();
  h.work[0].emit(result(), true);
  await first;
  const failed = assert.rejects(h.evaluator.evaluate('second'), /engine failed/);
  await setImmediate();
  h.status({ state: 'error', error: 'engine failed' });
  await failed;
  assert.equal(h.counts().destroyed, 1);
  const retried = h.evaluator.evaluate('retry');
  await setImmediate();
  h.work[2].emit(result(), true);
  await retried;
  assert.equal(h.counts().created, 2);
  h.evaluator.destroy();
});

test('synchronous boot errors reject promptly', async () => {
  const evaluator = new XiangqiPuzzleEngine(status => {
    status({ state: 'error', error: 'no shared memory' });
    return {
      prepare: () => Promise.reject(new Error('no shared memory')),
      start() {},
      stop() {},
      destroy() {},
    };
  });
  await assert.rejects(evaluator.evaluate('fen'), /no shared memory/);
  evaluator.destroy();
});

test('completed analysis reaches adjudication even without a usable exact score', async () => {
  const h = harness();
  for (const score of [
    {},
    { redCp: NaN },
    { redMate: Infinity },
    { cp: 800 },
    { redCp: 800, bound: 'lower' as const },
  ]) {
    const completed = h.evaluator.evaluate('fen');
    await setImmediate();
    const analysis = { ...result(), score };
    h.work[h.work.length - 1].emit(analysis, true);
    assert.equal(await completed, analysis);
  }
  h.evaluator.destroy();
});

test('preparation does not consume the search watchdog; a hung search is discarded', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let prepared!: () => void;
  const h = harness(
    new Promise<void>(resolve => {
      prepared = resolve;
    }),
  );
  const timedOut = assert.rejects(h.evaluator.evaluate('loading'), /timed out/);
  t.mock.timers.tick(5 * XIANGQI_PUZZLE_ENGINE_TIMEOUT_MS);
  await setImmediate();
  assert.equal(h.work.length, 0);
  assert.equal(h.counts().destroyed, 0);
  prepared();
  await setImmediate();
  assert.equal(h.work.length, 1);
  t.mock.timers.tick(XIANGQI_PUZZLE_ENGINE_TIMEOUT_MS);
  await timedOut;
  assert.equal(h.counts().destroyed, 1);
  const cancelled = assert.rejects(h.evaluator.evaluate('another'), /cancelled/);
  h.evaluator.destroy();
  await cancelled;
  await assert.rejects(h.evaluator.evaluate('after destruction'), /destroyed/);
});

test('mate searches reserve one logical CPU above three remaining turns', () => {
  for (const [cpus, threads, longer] of [
    [1, 1, 1],
    [2, 1, 1],
    [3, 1, 2],
    [4, 2, 3],
    [6, 3, 5],
    [8, 4, 7],
    [12, 6, 11],
    [16, 8, 15],
    [32, 16, 31],
  ]) {
    assert.equal(puzzleEngineThreads(cpus), threads);
    assert.equal(puzzleEngineThreads(cpus, 3), threads);
    assert.equal(puzzleEngineThreads(cpus, 4), longer);
  }
});

test('the prepared pool and the first bounded search use the same thread count', async () => {
  let prepared: number | undefined;
  const evaluator = new XiangqiPuzzleEngine((_, threads) => {
    prepared = threads;
    return {
      prepare: () => Promise.resolve(),
      start: work => {
        assert.equal(work.threads, prepared);
        assert.equal(work.threads, puzzleEngineThreads(undefined, 6));
        work.emit(result(), true);
      },
      stop: () => {},
      destroy: () => {},
    };
  });
  await evaluator.prepare(6);
  await evaluator.evaluate('position', undefined, undefined, { remaining: 6, legalMoves: ['a1a2'] });
  evaluator.destroy();
});

test('zalD3 H4+3 keeps the same search running past an inconclusive first second', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/zalD3.json', import.meta.url), 'utf8')) as {
    initialFen: string;
    moves: string[];
    puzzleFen: string;
    solution: string[];
    state: RulesState;
    trace: string[];
  };
  const { evaluateAlternative } = await import('../src/alternative.ts');
  const { makeObjective } = await import('../src/xiangqiAdjudication.ts');
  const objective = makeObjective(
    fixture.puzzleFen,
    fixture.solution,
    {
      objective: 'mate',
      solutions: [fixture.solution],
    },
    fixturePositions(fixture.puzzleFen, fixture.solution),
  );
  {
    const commands: string[] = [];
    const protocol = new PikafishProtocol(undefined, undefined, {
      threads: puzzleEngineThreads(undefined, objective.allowance - 1),
      hashSize: 16,
    });
    protocol.connected(command => commands.push(command));
    protocol.received('uciok');
    protocol.received('readyok');
    const evaluator = new XiangqiPuzzleEngine(() => ({
      prepare: () => Promise.resolve(),
      start: work => protocol.compute({ ...work, stopRequested: false }),
      stop: () => protocol.compute(),
      destroy: () => protocol.compute(),
    }));
    const evaluation = evaluateAlternative(
      evaluator,
      objective,
      fixture.state,
      1,
      {
        initialFen: fixture.initialFen,
        moves: fixture.moves,
        ruleset: 'unrestricted-v1',
      },
      () => true,
    );
    await setImmediate();
    let elapsed = 0;
    const tickTo = (time: number) => {
      t.mock.timers.tick(time - elapsed);
      elapsed = time;
    };
    const receive = (index: number) => {
      const info = fixture.trace[index];
      tickTo(Number(/\btime (\d+)/.exec(info)![1]));
      protocol.received(info);
    };
    receive(0);
    assert.match(commands.at(-1)!, /^go movetime 2000 puzzlemate \d+ searchmoves e9f9$/);
    tickTo(1000);
    assert.ok(!commands.includes('stop'));
    receive(1);
    tickTo(2000);
    protocol.received('bestmove e9f9');
    const result = await evaluation;
    assert.equal(result?.evaluation.depth, 17);
    assert.equal(result?.evaluation.score.redCp, -886);
    assert.equal(result?.exhausted, true);
    assert.deepEqual(result?.decision, { result: 'fail', reason: 'noMateFound' });
    assert.equal(commands.filter(c => c.startsWith('go ')).length, 1, 'failure never starts another search');
    assert.ok(commands.some(c => c.startsWith('position fen ') && c.endsWith('f6g8')));
    evaluator.destroy();
  }
});
