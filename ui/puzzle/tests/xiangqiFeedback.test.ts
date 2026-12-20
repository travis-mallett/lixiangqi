import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { VNode } from 'snabbdom';

import type PuzzleCtrl from '../src/ctrl.ts';
import { evaluationPercent } from '../src/evaluationProgress.ts';
import { FeedbackProgress } from '../src/feedbackProgress.ts';
import { PuzzleSolutions, solveFeedback } from '../src/solutions.ts';
import { makeXiangqiNode } from '../src/xiangqi.ts';
import { isEfficientMate } from '../src/xiangqiAdjudication.ts';

mock.module('lib/permalog', { namedExports: { log: () => Promise.resolve() } });
const { default: feedback } = await import('../src/view/feedback.ts');

for (const player of ['red', 'black'] as const) {
  const sign = player === 'red' ? 1 : -1;
  test(`${player}: equally short and faster mating alternatives are best moves`, () => {
    assert.equal(isEfficientMate(2, { redMate: 2 * sign }, player), true);
    assert.equal(isEfficientMate(2, { redMate: sign }, player), true);
    assert.equal(isEfficientMate(2, { redMate: 3 * sign }, player), false);
    assert.equal(isEfficientMate(2, { redMate: -2 * sign }, player), false);
    assert.equal(isEfficientMate(2, { redCp: 1000 * sign }, player), false);
  });
}

Object.assign(globalThis, {
  i18n: {
    site: {
      solution: 'Solution',
      yourTurn: 'Your turn',
      getAHint: 'Get a Hint',
      viewTheSolution: 'View the Solution',
      retry: 'Retry',
      loadingEngine: 'Loading engine...',
      startingEngine: 'Starting engine...',
      depthX: (depth: number) => `Depth ${depth}`,
      engineDownloadProgress: (percent: string, loaded: string, total: string) =>
        `Downloading engine: ${percent} (${loaded} / ${total} MB)`,
    },
    puzzle: {
      bestSolution: 'Best solution!',
      mateInMoves: (n: number) => (n === 1 ? 'Mate in 1 move.' : `Mate in ${n} moves.`),
      solvedInMoves: (n: number) => `Solved in ${n} moves.`,
      bestSolutionMoves: (n: number) => `Best solution takes ${n} moves.`,
      evaluatingMove: 'Checking move…',
      preparingPuzzle: 'Preparing puzzle…',
      engineDownloadProgress: (percent: string, loaded: string, total: string) =>
        `${percent} · ${loaded} / ${total} MB`,
      engineDownloadSize: (size: string) => `${size} MB downloaded`,
      engineUnavailable: 'Couldn’t load engine',
      retryToContinue: 'Retry to continue.',
      alternativeEvaluationUnavailable: 'Couldn’t check move',
      noResultRecorded: 'Unscored. Try again.',
      hintUnavailable: 'Couldn’t get hint',
      noMateFound: 'No mate found',
      forcedMateLost: 'No mate within remaining moves',
      solutionBranchesUnavailable: 'Some lines didn’t load.',
      findTheBestMoveForRed: 'Find the best move for red.',
      findTheBestMoveForBlack: 'Find the best move for black.',
      bestMove: 'Best move!',
      goodMove: 'Good move!',
      mateStillForced: 'Mate is still forced.',
      advantageHeld: 'You’re still ahead.',
      tryShorterLine: 'Try a shorter line',
      onLastMove: 'On your last move',
      movesLeft: Object.assign((n: number) => `${n} moves left`, {
        asArray: (n: number, count: VNode) => [count, n === 1 ? 'move left' : 'moves left'],
      }),
      movesNeeded: (n: number) => `Needs ${n} more moves`,
      mateExceedsAllowance: 'Mate too long',
      tryAnotherMove: 'Try another move',
      keepGoing: 'Keep going.',
      advantageLost: 'A stronger move exists',
      tryAgain: 'Try again',
      moveAllowanceExceeded: 'Out of moves',
      trySomethingElse: 'Try something else.',
      puzzleSuccess: 'Success!',
      reviewSolution: 'Review the best moves.',
      continueTraining: 'Continue training',
    },
  },
});

test('solve feedback compares player turns to the shortest published line, even after adding a faster win', () => {
  const tree = new PuzzleSolutions([
    ['a', 'b', 'c', 'd', 'e'],
    ['f', 'g', 'h'],
  ]);
  tree.add(['i'], false);
  assert.equal(tree.shortestPublished, 2);
  assert.deepEqual(solveFeedback('mate', 1, tree.shortestPublished), ['Best solution!', 'Mate in 1 move.']);
  assert.deepEqual(solveFeedback('mate', 2, tree.shortestPublished), ['Best solution!', 'Mate in 2 moves.']);
  assert.deepEqual(solveFeedback('tactic', 2, tree.shortestPublished), [
    'Best solution!',
    'Solved in 2 moves.',
  ]);
  for (const objective of ['mate', 'tactic'] as const)
    assert.deepEqual(solveFeedback(objective, 3, tree.shortestPublished), [
      'Solved in 3 moves.',
      'Best solution takes 2 moves.',
    ]);
});

function controller(overrides: Partial<PuzzleCtrl> = {}): PuzzleCtrl {
  return {
    engineStatus: { state: 'ready' },
    feedbackProgress: new FeedbackProgress(() => {}),
    node: { children: [] },
    mode: 'play',
    lastFeedback: 'init',
    pov: 'white',
    data: { puzzle: { playback: { objective: 'mate' } } },
    failureMessage() {
      return i18n.puzzle[this.xiangqiFailure!];
    },
    showHint: () => false,
    toggleHint() {},
    viewSolution() {},
    retryPuzzle() {},
    ...overrides,
  } as PuzzleCtrl;
}

function visibleText(node: unknown): string {
  if (!node) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  const vnode = node as VNode;
  return [vnode.text, ...(vnode.children ?? []).map(visibleText)].filter(Boolean).join(' ');
}

test('cached preparation and brief downloads keep the same prompt', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ctrl = controller();
  const prompt = visibleText(feedback(ctrl));
  for (const state of ['loading', 'initializing', 'ready'] as const) {
    ctrl.engineStatus = { state };
    ctrl.feedbackProgress.engine(ctrl.engineStatus);
    t.mock.timers.tick(1000);
    assert.equal(visibleText(feedback(ctrl)), prompt);
  }
  ctrl.feedbackProgress.engine({ state: 'downloading', bytes: 0, total: 0 });
  t.mock.timers.tick(200);
  ctrl.feedbackProgress.engine({ state: 'initializing' });
  t.mock.timers.tick(500);
  assert.equal(visibleText(feedback(ctrl)), prompt);
});

test('a sustained download shows the actual transfer, without a starting message', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ctrl = controller({ engineStatus: { state: 'downloading', bytes: 20_000_000, total: 50_000_000 } });
  ctrl.feedbackProgress.engine({ state: 'downloading', bytes: 0, total: 0 });
  t.mock.timers.tick(200);
  ctrl.feedbackProgress.engine(ctrl.engineStatus);
  t.mock.timers.tick(100);
  const text = visibleText(feedback(ctrl));
  assert.equal(text, 'Preparing puzzle… 40% · 20 / 50 MB');
  assert.ok(!text.includes('Your turn'));
  ctrl.engineStatus = { state: 'initializing' };
  ctrl.feedbackProgress.engine(ctrl.engineStatus);
  assert.match(visibleText(feedback(ctrl)), /Your turn/);
});

test('engine bursts refresh only the visible feedback and stop on reset', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const redraw = t.mock.fn();
  const refresh = t.mock.fn();
  const progress = new FeedbackProgress(redraw);
  const update = (depth: number) => progress.update({ state: 'evaluating', depth, percent: depth });
  update(1);
  t.mock.timers.tick(300);
  progress.refresh = refresh;
  for (let depth = 2; depth <= 20; depth++) update(depth);
  t.mock.timers.tick(100);
  assert.equal(redraw.mock.callCount(), 1);
  assert.equal(refresh.mock.callCount(), 1);
  assert.deepEqual(progress.visible, { state: 'evaluating', depth: 20, percent: 20 });
  update(21);
  progress.clear();
  t.mock.timers.tick(200);
  assert.equal(refresh.mock.callCount(), 1);
  assert.equal(progress.visible, undefined);
});

test('only sustained deviation searches replace the existing message with live depth', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const lastFeedback of ['init', 'good', 'fail'] as const) {
    const ctrl = controller({ lastFeedback, xiangqiBestMove: true, xiangqiFailure: 'advantageLost' });
    const before = visibleText(feedback(ctrl));
    ctrl.feedbackProgress.update({ state: 'evaluating', depth: 1, percent: 0 });
    t.mock.timers.tick(299);
    assert.equal(visibleText(feedback(ctrl)), before);
    t.mock.timers.tick(1);
    assert.equal(visibleText(feedback(ctrl)), 'Checking move… Depth 1');
    ctrl.feedbackProgress.update({ state: 'evaluating', depth: 19, percent: 60 });
    assert.equal(visibleText(feedback(ctrl)), 'Checking move… Depth 19');
    ctrl.feedbackProgress.clear();
    assert.equal(visibleText(feedback(ctrl)), before);
  }
});

test('measured search work follows the fixed budget and reserves space for completion', () => {
  assert.equal(evaluationPercent(0), 0);
  assert.equal(evaluationPercent(-1), 0);
  assert.equal(evaluationPercent(500), 47.5);
  assert.equal(evaluationPercent(1_000), 95);
  assert.equal(evaluationPercent(60_000), 95);
});

test('initial prompt retains the right general and never shows a move count', () => {
  for (const pov of ['white', 'black'] as const) {
    const color = pov === 'white' ? 'red' : 'black';
    const prompt = feedback(controller({ pov }));
    assert.equal(visibleText(prompt), `Your turn Find the best move for ${color}.`);
    assert.ok(JSON.stringify(prompt).includes('piece.general.' + color));
  }
});

test('equally efficient moves share the praise while longer mates and tactics explain the advantage', () => {
  const best = controller({ lastFeedback: 'good', panelMove: { glyph: 'published', move: 'a1a2' } });
  assert.equal(visibleText(feedback(best)), 'Best move! Keep going.');
  const allowed = controller({
    lastFeedback: 'good',
    xiangqiBestMove: false,
    panelMove: { glyph: 'accepted', move: 'a1a4', allowance: { total: 4, left: 1 } },
  });
  assert.equal(visibleText(feedback(allowed)), 'Good move! Mate is still forced. 1 move left');
  allowed.xiangqiBestMove = true;
  assert.equal(visibleText(feedback(allowed)), 'Best move! Keep going. 1 move left');
  allowed.data.puzzle.playback.objective = 'tactic';
  assert.equal(visibleText(feedback(allowed)), 'Good move! You’re still ahead. 1 move left');
});

test('a longer mate labels the required distance separately from the remaining allowance', () => {
  const ctrl = controller({
    lastFeedback: 'fail',
    xiangqiFailure: 'mateExceedsAllowance',
    xiangqiFailureDetail: { needed: 4, remaining: 3 },
    panelMove: { glyph: 'failed', move: 'a1a4', allowance: { total: 4, left: 3 } },
  });
  assert.equal(visibleText(feedback(ctrl)), 'Mate too long Needs 4 more moves 3 moves left');
  const rejected = feedback(
    controller({
      lastFeedback: 'fail',
      xiangqiFailure: 'mateExceedsAllowance',
      xiangqiFailureDetail: { needed: 4, remaining: 3 },
      panelMove: { glyph: 'failed', move: 'a1a4' },
    }),
  );
  assert.equal(visibleText(rejected), 'Mate too long Needs 4 more moves · 3 moves left');
  assert.ok(!JSON.stringify(rejected).includes('puzzle__allowance'));
});

test('move exhaustion stays succinct without a hint or redundant encouragement', () => {
  const text = visibleText(
    feedback(
      controller({
        lastFeedback: 'fail',
        xiangqiFailure: 'moveAllowanceExceeded',
        panelMove: { glyph: 'failed', move: 'a1a4', allowance: { total: 4, left: 0 } },
      }),
    ),
  );
  assert.equal(text, 'Out of moves Try a shorter line 0 moves left');
  assert.ok(!text.includes('Get a Hint'));
  assert.ok(!text.includes('Try something else'));
});

test('lost advantage stays succinct', () => {
  assert.match(
    visibleText(feedback(controller({ lastFeedback: 'fail', xiangqiFailure: 'advantageLost' }))),
    /A stronger move exists/,
  );
});

test('completion displays performance statistics only for a solved puzzle', () => {
  const ctrl = controller({
    mode: 'view',
    lastFeedback: 'win',
    data: {} as PuzzleCtrl['data'],
    node: { fen: 'position' } as PuzzleCtrl['node'],
    initialNode: makeXiangqiNode(
      { fen: 'position', ply: 0, turn: 'red', legalMoves: [], check: false, gameResult: '*' },
      '',
      '',
      0,
    ),
    nextPuzzle() {},
    solvedMessage: () => solveFeedback('mate', 5, 2),
  });
  const solved = visibleText(feedback(ctrl));
  assert.match(solved, /Solved in 5 moves\. Best solution takes 2 moves\./);
  assert.ok(!solved.includes('Success!'));
  ctrl.lastFeedback = 'fail';
  const revealed = visibleText(feedback(ctrl));
  assert.equal(revealed, 'Solution Review the best moves.');
  assert.ok(!revealed.includes('Solved in'));
});

test('separate an incomplete search from a verified defense and from an unscored error', () => {
  const ctrl = controller({ lastFeedback: 'fail', xiangqiFailure: 'noMateFound' });
  assert.equal(visibleText(feedback(ctrl)), 'No mate found Try another move');
  ctrl.xiangqiFailure = 'forcedMateLost';
  assert.equal(visibleText(feedback(ctrl)), 'No mate within remaining moves Try another move');
  ctrl.xiangqiEngineError = true;
  assert.equal(visibleText(feedback(ctrl)), 'Couldn’t check move Unscored. Try again.');
  ctrl.xiangqiRetry = ctrl.toggleHint;
  assert.equal(visibleText(feedback(ctrl)), 'Couldn’t get hint Try again');
  ctrl.engineStatus = { state: 'error', error: 'offline' };
  assert.equal(visibleText(feedback(ctrl)), 'Couldn’t load engine Retry to continue.');
});
