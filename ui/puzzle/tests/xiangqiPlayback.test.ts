import type { BoardInteraction, BoardPresentation, BoardView } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import type { EngineAnalysis } from 'lib/ceval/engines/pikafishProtocol';

import type { PuzzleOpts } from '../src/interfaces.ts';
import { fixturePositions, withPositions } from './positionFixtures.ts';

mock.module(new URL('../src/keyboard.ts', import.meta.url).href, { defaultExport: () => {} });
mock.module('lib/bigFileStorage', { namedExports: { bigFileStorage: () => ({}) } });
mock.module('lib/permalog', { namedExports: { log: () => Promise.resolve() } });
const { default: PuzzleCtrl } = await import('../src/ctrl.ts');
const { default: XiangqiPuzzleEngine } = await import('../src/xiangqiPuzzleEngine.ts');

const fen = '4k4/9/9/9/4p4/9/9/9/9/R3K4 w - - 0 1';
const opts = (): PuzzleOpts =>
  withPositions({
    data: {
      variant: 'xiangqi',
      puzzle: {
        id: 'test',
        playback: { objective: 'tactic', startingCp: 800, solutions: [['a1a2', 'e10d10', 'a2a3']] },
        rating: 1500,
        plays: 1,
        initialPly: 0,
        themes: [],
        state: { fen, ply: 0, turn: 'red', legalMoves: ['a1a2', 'a1a4'], check: false, gameResult: '*' },
      },
      game: { id: 'test', initialFen: fen, moves: [], rated: false, players: [] as any },
      angle: { key: 'mix', name: 'mix', desc: '', icon: 'mix.svg' },
    },
    pref: {
      animation: { duration: 0 },
      notationStyle: 'wxf',
      coords: 0,
      destination: true,
      highlight: true,
      moveEvent: 0,
      blindfold: false,
    },
    settings: { difficulty: 'normal' },
    showRatings: false,
  });

function controller(
  options = opts(),
  starting = async (): Promise<EngineAnalysis> => ({
    engine: 'test',
    depth: 18,
    nodes: 1,
    nps: 1,
    timeMs: 1,
    score: { redCp: 800 },
    lines: [],
  }),
  prepare = async (): Promise<void> => {},
) {
  Object.assign(site, { sound: { load() {}, play() {}, say() {}, move() {} }, blindMode: true });
  const chain = {
    addClass() {
      return chain;
    },
    on() {
      return chain;
    },
  };
  Object.assign(globalThis, { $: () => chain, location: window.location });
  (window as any).lichess = {};
  const initialSearch = mock.method(XiangqiPuzzleEngine.prototype, 'evaluate', starting);
  const preparation = mock.method(XiangqiPuzzleEngine.prototype, 'prepare', prepare);
  const ctrl = new PuzzleCtrl(withPositions(options), () => {});
  preparation.mock.restore();
  initialSearch.mock.restore();
  const results: boolean[] = [];
  const sendResult = ctrl.sendResult;
  ctrl.sendResult = async win => {
    results.push(win);
  };
  ctrl.autoNext(false);
  return { ctrl, results, sendResult };
}

async function readyController(options = opts()) {
  const result = controller(options);
  await new Promise<void>(resolve => setImmediate(resolve));
  return result;
}

function optionsWithSourceHistory(): PuzzleOpts {
  const options = opts();
  options.data.game.moves = ['a1a2', 'e10d10', 'a2a1', 'd10e10'];
  options.data.puzzle.state = {
    ...fixturePositions(fen, options.data.game.moves).at(-1)!,
    legalMoves: ['a1a2', 'a1a4'],
  };
  return options;
}

test('puzzle highlights and legal targets follow independent account settings without changing moves', async () => {
  for (const highlight of [false, true])
    for (const destination of [false, true]) {
      const options = opts();
      Object.assign(options.pref, { highlight, destination });
      const { ctrl } = await readyController(options);
      const presentations: BoardPresentation[] = [];
      const interactions: BoardInteraction[] = [];
      ctrl.showGround(
        {
          setPresentation: value => presentations.push(value),
          display() {},
          setInteraction: value => interactions.push(value),
        } as BoardView,
        { kind: 'confirmation' },
      );
      assert.equal(presentations[0].highlight, highlight);
      const play = interactions[0];
      assert.equal(play.mode, 'play');
      assert.equal(play.showDestinations, destination);
      assert.deepEqual(play.destinations.get('a1'), ['a2', 'a4']);
    }
});

test('the first answer records solver moves and foreground time only', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 100;
  let hidden = false;
  t.mock.method(performance, 'now', () => now);
  t.mock.getter(document, 'hidden', () => hidden);
  const { ctrl, sendResult } = await readyController(optionsWithSourceHistory());
  t.mock.timers.tick(0);
  now = 1300;
  hidden = true;
  document.dispatchEvent(new window.Event('visibilitychange'));
  now = 6300;
  hidden = false;
  document.dispatchEvent(new window.Event('visibilitychange'));
  ctrl.playUci('a1a2');
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'e10d10');
  now = 8200;
  const post = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = init!.body as FormData;
    assert.equal(body.get('moves'), '1');
    assert.equal(body.get('elapsedMillis'), '3100');
    assert.equal(body.get('line'), 'a1a2 e10d10');
    return new Response(JSON.stringify({ next: opts().data }));
  });
  await sendResult(false);
  await sendResult(true);
  assert.equal(post.mock.callCount(), 1);
});

test('only a reviewed tactical continuation accompanies the played solver line', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results, sendResult } = await readyController();
  t.mock.timers.tick(0);
  const line = ['a1a4', 'e10d10'];
  const positions = fixturePositions(fen, line);
  const internal = ctrl as any;
  internal.xiangqiObjective.targetPosition = positions[1].fen.split(' ').slice(0, 2).join(' ');
  internal.xiangqiEngine = {
    evaluate: async () => ({
      ...matingAnalysis([line[1]]),
      score: { redCp: 800 },
      replayed: [{ move: line[1], notation: '', chineseNotation: '', state: positions[2] }],
    }),
  };
  const bodies: FormData[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    if (init?.body instanceof FormData) {
      bodies.push(init.body);
      return Response.json({ next: opts().data });
    }
    return Response.json({ ...positions[1], legalMoves: [line[1]], notation: 'R9+3', chineseNotation: '' });
  });
  await internal.playXiangqiUciAt(ctrl.path, line[0]);
  assert.deepEqual(results, [true]);
  await sendResult(true);
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].get('line'), line[0]);
  assert.equal(bodies[0].get('continuation'), line[1]);
  assert.equal(bodies[0].get('moves'), '1');
});

test('a throttled result retries the immutable first attempt after review and advances only on acknowledgement', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = optionsWithSourceHistory();
  options.settings.color = 'white';
  const { ctrl, sendResult } = await readyController(options);
  t.mock.timers.tick(0);
  ctrl.session.clear();
  ctrl.playUci('a1a2');
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  const messages: string[] = [];
  t.mock.method(ctrl as any, 'retrySave', async (message: string) => {
    messages.push(String(message));
    return false;
  });
  const bodies: [string, FormDataEntryValue][][] = [];
  const next = opts().data;
  next.puzzle.id = 'newid';
  const ack = Promise.withResolvers<Response>();
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    bodies.push([...(init!.body as FormData).entries()]);
    if (bodies.length === 1) return new Response('', { status: 429 });
    return ack.promise;
  });
  ctrl.completed = true;
  ctrl.mode = 'view';
  await sendResult(false);
  assert.deepEqual(messages, ['site.tooManyRequests']);
  assert.equal(ctrl.session.get().rounds.length, 0);
  ctrl.jump(ctrl.initialPath);
  ctrl.opts.settings.color = 'black';
  ctrl.hintHasBeenShown(true);
  await sendResult(true);
  assert.equal(bodies.length, 1);
  t.mock.method(ctrl, 'routerWithLang', () => location.pathname);
  ctrl.nextPuzzle();
  ctrl.nextPuzzle();
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1], bodies[0]);
  assert.equal(new Map(bodies[1]).get('color'), 'white');
  assert.equal(new Map(bodies[1]).get('line'), 'a1a2 e10d10');
  assert.equal(new Map(bodies[1]).get('win'), 'false');
  assert.equal(ctrl.data.puzzle.id, 'test');
  ack.resolve(Response.json({ next, round: { win: false, ratingDiff: -2 } }));
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.data.puzzle.id, 'newid');
  assert.equal(ctrl.session.get().rounds.length, 1);
  assert.equal(ctrl.session.get().rounds[0].result, false);
});

test('a transient save failure can be retried without double counting the attempt', async t => {
  const { ctrl, sendResult } = await readyController();
  ctrl.session.clear();
  const messages: string[] = [];
  t.mock.method(ctrl as any, 'retrySave', async (message: string) => {
    messages.push(String(message));
    return true;
  });
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++calls === 1) throw new TypeError('offline');
    return Response.json({ next: opts().data });
  });
  await sendResult(false);
  assert.equal(calls, 2);
  assert.deepEqual(messages, ['site.mapSaveError']);
  assert.equal(ctrl.session.get().rounds.length, 1);
});

test('completion sends the solver moves and defense without the source-game prefix', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, sendResult } = await readyController(optionsWithSourceHistory());
  t.mock.timers.tick(0);
  ctrl.playUci('a1a2');
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  ctrl.playUci('a2a3');
  await new Promise<void>(resolve => setImmediate(resolve));
  const post = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = init!.body as FormData;
    assert.equal(body.get('win'), 'true');
    assert.equal(body.get('line'), 'a1a2 e10d10 a2a3');
    assert.equal(body.get('moves'), '2');
    return new Response(JSON.stringify({ next: opts().data }));
  });
  await sendResult(true);
  assert.equal(post.mock.callCount(), 1);
});

for (const mode of ['play', 'try'] as const)
  test(`${mode}: historical input preserves source history and sends no move request`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { ctrl, results } = await readyController(optionsWithSourceHistory());
    t.mock.timers.tick(0);
    ctrl.mode = mode;
    const { first, next, last } = await import('../src/control.ts');
    first(ctrl);
    next(ctrl);
    next(ctrl);
    const historicalPath = ctrl.path;
    const state = (ctrl.node as import('../src/xiangqi.ts').XiangqiPuzzleNode).state;
    state.legalMoves = ['a2a1'];
    assert.equal(state.turn, 'red', 'historical turn matches the puzzle player');
    const originalTree = JSON.stringify(ctrl.tree.root);
    const fetch = t.mock.method(globalThis, 'fetch', async () => assert.fail('history is read-only'));

    assert.equal(ctrl.boardSetup().canMove, false);
    assert.deepEqual(ctrl.boardSetup().legalMoves, []);
    ctrl.userXiangqiMove('a2a1');
    ctrl.playUci('a2a1');
    await (ctrl as any).playXiangqiUciAt(historicalPath, 'a2a1');
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(JSON.stringify(ctrl.tree.root), originalTree);
    assert.equal(ctrl.path, historicalPath);
    assert.equal(ctrl.xiangqiEngineError, false);
    assert.equal(ctrl.completed, false);
    assert.deepEqual(results, []);

    last(ctrl);
    assert.equal(ctrl.path, ctrl.initialPath);
    assert.equal(ctrl.boardSetup().canMove, true);
    assert.equal(ctrl.canHint(), true);
  });

test('source history permits normal solving, automatic defense, and historical review', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = optionsWithSourceHistory();
  options.data.puzzle.solutionLabels = [
    { notation: 'R9+1', chineseNotation: '車九進一' },
    { notation: 'K5=4', chineseNotation: '將五平四' },
  ];
  const { ctrl, results } = await readyController(options);
  t.mock.timers.tick(0);
  const requests: { moves: string[]; move: string }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const request = JSON.parse(init!.body as string);
    requests.push(request);
    return new Response(
      JSON.stringify({
        ...fixturePositions(request.initialFen, [...request.moves, request.move]).at(-1)!,
        legalMoves: ['a2a3'],
        notation: request.move,
        chineseNotation: request.move,
      }),
    );
  });

  ctrl.userXiangqiMove('a1a2');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'a1a2');
  assert.equal(ctrl.node.notation, 'R9+1');
  assert.equal(ctrl.moveFeedback?.glyph, 'published');
  assert.equal(ctrl.moveFeedback?.allowance, undefined);
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'e10d10', 'automatic defender reply is accepted');
  assert.equal(ctrl.moveFeedback?.move, 'a1a2');
  assert.equal(ctrl.boardSetup().canMove, true);
  ctrl.playUci('a2a3');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(requests, [], 'the published solver and defender moves play offline');
  assert.deepEqual(results, [true]);
  assert.equal(ctrl.mode, 'view');

  ctrl.userJump('a1a2/e10d10');
  assert.equal(ctrl.moveFeedback, undefined);
  const historicalNode = ctrl.node;
  const sourceContinuation = historicalNode.children[0];
  assert.equal(ctrl.boardSetup().canMove, true, 'review still permits historical moves');
  ctrl.playUci('a2a4');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'a2a4');
  assert.deepEqual(
    requests.map(request => request.moves),
    [['a1a2', 'e10d10']],
  );
  assert.equal(historicalNode.children[0], sourceContinuation, 'review retains the source continuation');
  assert.equal(historicalNode.children.length, 2);
  assert.deepEqual(results, [true], 'review does not submit another result');
});

for (const source of [
  'primary',
  'other published',
  'accepted continuation',
  'cached verdict',
  'unknown',
] as const)
  test(`the thinking glyph follows the verdict, not rules latency (${source})`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const options = opts();
    const line = ['a1a4', 'e10d10', 'a4a5'];
    if (source === 'other published') options.data.puzzle.playback.solutions.push(line);
    const { ctrl } = await readyController(options);
    t.mock.timers.tick(0);
    if (source === 'accepted continuation') ctrl.solutions.add(line);
    if (source === 'cached verdict')
      (ctrl as any).alternatives.set(line[0], {
        decision: { result: 'continue' },
        evaluation: { bestMove: line[1], lines: [] },
        bestMove: false,
      });
    const rules = Promise.withResolvers<Response>();
    const fetch = t.mock.method(globalThis, 'fetch', () => rules.promise);
    const seen: string[] = [];
    const observer = t.mock.method(ctrl, 'setAutoShapes', () => {
      const mark = ctrl.moveFeedback;
      if (mark) seen.push(mark.glyph);
    });
    ctrl.ground({ playPremove() {} } as any);
    t.mock.method(ctrl, 'showGround', () => ctrl.setAutoShapes());
    t.mock.method(ctrl as any, 'playXiangqiSound', () => {});
    const move = source === 'primary' ? 'a1a2' : line[0];
    const work = (ctrl as any).playXiangqiUciAt(ctrl.path, move);
    assert.equal(fetch.mock.callCount(), source === 'primary' ? 0 : 1);
    assert.deepEqual(seen, source === 'unknown' ? ['evaluating'] : []);
    if (source !== 'primary') {
      const setup = ctrl.boardSetup();
      assert.equal(setup.canMove, false);
      assert.equal(setup.position.active, 'black');
      assert.equal(setup.position.pieces.has('a1'), false);
      assert.equal(setup.position.pieces.get('a4')?.participant, 'red');
      assert.equal(ctrl.path, ctrl.initialPath);
    }
    t.mock.timers.tick(299);
    assert.equal(ctrl.feedbackProgress.visible, undefined);
    t.mock.timers.tick(1);
    assert.deepEqual(
      ctrl.feedbackProgress.visible,
      source === 'unknown' ? { state: 'evaluating', depth: 0, percent: 0 } : undefined,
    );
    if (source === 'unknown') {
      observer.mock.restore();
      let marks: { from: string; svg?: string; followPiece?: boolean }[] = [];
      ctrl.ground({ setMarks: (next: typeof marks) => (marks = next) } as any);
      ctrl.setAutoShapes();
      assert.equal(marks[0].from, 'a4');
      assert.equal(marks[0].followPiece, true);
      assert.match(marks[0].svg!, /puzzle-glyph evaluating/);
      ctrl.moveAnnotations(false);
      assert.deepEqual(marks, []);
      ctrl.moveAnnotations(true);
      (ctrl as any).cancelXiangqiWork();
      assert.deepEqual(marks, []);
      assert.equal(ctrl.boardSetup().position.pieces.get('a1')?.participant, 'red');
      assert.equal(ctrl.feedbackProgress.visible, undefined);
    }
    rules.resolve(
      Response.json({
        ...fixturePositions(fen, line)[1],
        legalMoves: [line[1]],
        notation: move,
        chineseNotation: move,
      }),
    );
    await work;
    if (source === 'unknown') {
      assert.equal(ctrl.moveFeedback, undefined);
      assert.equal(ctrl.path, ctrl.initialPath);
    } else {
      assert.equal(seen.includes('evaluating'), false);
      assert.equal(
        seen.at(-1),
        source === 'primary' || source === 'other published' ? 'published' : 'accepted',
      );
    }
  });

test('a tactical deviation confirms the preview once and uses the verified reply without more requests', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const { ctrl, results } = await readyController();
  t.mock.timers.tick(0);
  const line = ['a1a4', 'e10d10'];
  const positions = fixturePositions(fen, line);
  const rules = Promise.withResolvers<Response>();
  const fetch = t.mock.method(globalThis, 'fetch', () => rules.promise);
  const transitions: { kind: string; id?: string; effects?: string[] }[] = [];
  ctrl.ground({
    element: document.createElement('div'),
    display: (_: unknown, transition: (typeof transitions)[number]) => transitions.push(transition),
    presentTransition: (transition: (typeof transitions)[number]) => transitions.push(transition),
    setInteraction() {},
    setPresentation() {},
    setMarks() {},
    playPremove() {},
  } as any);
  (ctrl as any).xiangqiEngine = {
    evaluate: async (_: string, _history: unknown, _progress: unknown, root: unknown) => {
      assert.deepEqual(root, { legalMoves: [line[1]] });
      return {
        ...matingAnalysis([line[1]]),
        score: { redCp: 0 },
        replayed: [{ move: line[1], notation: 'verified', chineseNotation: '', state: positions[2] }],
      };
    },
  };
  const work = (ctrl as any).playXiangqiUciAt(ctrl.path, line[0]);
  assert.equal(transitions[0].kind, 'optimistic');
  assert.deepEqual(transitions[0].effects, []);
  assert.ok(transitions[0].id);
  now = 350;
  t.mock.timers.tick(now);
  assert.equal(ctrl.feedbackProgress.visible?.state, 'evaluating');
  rules.resolve(
    Response.json({
      ...positions[1],
      legalMoves: [line[1]],
      check: true,
      notation: 'R9+3',
      chineseNotation: '',
    }),
  );
  await work;
  assert.deepEqual(
    transitions.filter(t => t.effects !== undefined),
    [transitions[0], { kind: 'confirmation', id: transitions[0].id, effects: ['check'] }],
  );
  t.mock.timers.tick(649);
  assert.equal(ctrl.node.uci, line[0]);
  t.mock.timers.tick(1);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.notation, 'verified');
  assert.equal(ctrl.moveFeedback?.glyph, 'failed');
  assert.deepEqual(results, [false]);
  assert.equal(fetch.mock.callCount(), 1);
});

test('interrupting a scheduled defense quietly restores the original solver turn', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController(optionsWithSourceHistory());
  t.mock.timers.tick(0);
  const internal = ctrl as any;
  await internal.playXiangqiUciAt(ctrl.path, 'a1a2');
  assert.equal(ctrl.node.uci, 'a1a2');
  const restored: string[] = [];
  ctrl.ground({} as any);
  t.mock.method(ctrl, 'showGround', (_, transition) => restored.push(transition!.kind));
  internal.cancelXiangqiWork();
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.deepEqual(restored, ['correction']);
  assert.equal(ctrl.path, ctrl.initialPath);
  assert.equal(ctrl.boardSetup().canMove, true);
  assert.equal(ctrl.moveFeedback, undefined);
  assert.deepEqual(results, []);
});

test('move annotations default on, follow the solver through a reply and leave hints alone', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl } = await readyController();
  t.mock.timers.tick(0);
  assert.equal(ctrl.moveAnnotations(), true);
  ctrl.playUci('a1a2');
  await new Promise<void>(resolve => setImmediate(resolve));
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'e10d10');
  let marks: { from: string; svg?: string; brush?: string }[] = [];
  ctrl.ground({
    setMarks(next: typeof marks, layer: string) {
      assert.equal(layer, 'annotation');
      marks = next;
    },
  } as any);
  ctrl.showHint(true);
  ctrl.setAutoShapes();
  assert.equal(marks[1].from, 'a2');
  assert.match(marks[1].svg!, /puzzle-glyph published/);
  ctrl.moveAnnotations(false);
  assert.deepEqual(marks, [{ from: 'a2', brush: 'green' }]);
  ctrl.moveAnnotations(true);
  assert.equal(marks.length, 2);
  ctrl.blindfold(true);
  assert.equal(marks.length, 1);
  ctrl.blindfold(false);
  assert.equal(marks.length, 2);
});

test('preparation locks every player input without searching or recording an attempt', async t => {
  let ready!: () => void;
  const preparation = new Promise<void>(resolve => {
    ready = resolve;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    assert.fail('loading must not submit a move');
  });
  const { ctrl, results } = controller(opts(), undefined, () => preparation);
  assert.equal(ctrl.boardSetup().canMove, false);
  assert.deepEqual(ctrl.boardSetup().legalMoves, []);
  assert.equal(ctrl.canHint(), false);
  ctrl.userXiangqiMove('a1a2');
  ctrl.playUci('a1a2');
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(results, []);
  ready();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.boardSetup().canMove, true);
  assert.equal(ctrl.canHint(), true);
  assert.deepEqual(results, []);
});

test('startup failure exposes Retry before completion and recovery unlocks the board', async t => {
  t.mock.method(console, 'error', () => {});
  const { ctrl, results } = controller(opts(), undefined, async () => {
    throw new Error('download failed');
  });
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.engineStatus.state, 'error');
  assert.equal(ctrl.completed, false);
  assert.equal(ctrl.canRetry(), true);
  assert.equal(ctrl.boardSetup().canMove, false);
  t.mock.method(XiangqiPuzzleEngine.prototype, 'prepare', async () => {});
  ctrl.retryFailedMove();
  assert.equal(ctrl.canRetry(), false, 'retry cannot start overlapping preparations');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.engineStatus.state, 'ready');
  assert.equal(ctrl.boardSetup().canMove, true);
  assert.deepEqual(results, []);
});

test('only Hint is available until a failure or success, including keyboard Next', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { default: actions } = await import('../src/view/actions.ts');
  for (const outcome of ['fail', 'win'] as const) {
    const { ctrl, results } = await readyController();
    const children = () => actions(ctrl).children as import('snabbdom').VNode[];
    assert.deepEqual(
      children().map(v => v.data?.attrs?.disabled),
      [true, true, false, true, true],
    );
    assert.equal(children()[2].sel, 'button.fbt.hint');
    ctrl.nextPuzzle();
    ctrl.viewSolution();
    ctrl.retryPuzzle();
    assert.deepEqual(results, []);
    assert.equal(ctrl.completed, false);
    assert.equal(ctrl.mode, 'play');
    if (outcome === 'fail') (ctrl as any).setXiangqiFailure({ result: 'fail', reason: 'forcedMateLost' });
    ctrl.applyProgress(outcome);
    assert.equal(ctrl.canUseActions(), true);
    assert.equal(ctrl.canHint(), false);
    assert.equal(children()[2].sel, 'a.fbt.analyze');
    assert.ok(children()[2].data?.attrs?.href);
    assert.equal(children()[1].data?.attrs?.disabled, false);
    assert.equal(children()[3].data?.attrs?.disabled, false);
    assert.equal(children()[4].data?.attrs?.disabled, false);
    assert.equal(actions(ctrl).data?.class?.failed, outcome === 'fail');
    ctrl.retryPuzzle();
    assert.equal(ctrl.canUseActions(), true, 'completing a puzzle unlocks its review actions until Next');
    ctrl.initiate(opts().data);
    assert.equal(ctrl.canUseActions(), false);
    assert.equal(ctrl.canHint(), true);
  }
});

test('stored solution playback does not invoke the alternative evaluator', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  const internal = ctrl as any;
  internal.xiangqiEngine = {
    evaluate() {
      throw new Error('stored path must not evaluate');
    },
  };
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const positions = linePositions(fen, ctrl.data.puzzle.playback.solutions[0]);
  for (let index = 0; index < 3; index++) {
    const state = { ...positions[index + 1] };
    ctrl.addNode(makeXiangqiNode(state, ctrl.data.puzzle.playback.solutions[0][index], '', 0), ctrl.path);
    await internal.adjudicateXiangqi();
    assert.equal(ctrl.moveEvaluationDepth, undefined);
  }
  assert.deepEqual(results, [true]);
  assert.equal(ctrl.mode, 'view');
});

test('alternative playback caches the starting evaluation and continues with engine replies', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  const internal = ctrl as any;
  const evaluated: string[] = [];
  internal.xiangqiEngine = {
    evaluate: async (
      position: string,
      _history: unknown,
      progress: (analysis: EngineAnalysis) => void,
    ): Promise<EngineAnalysis> => {
      assert.equal(ctrl.moveEvaluationDepth, 0);
      progress({ depth: 7, timeMs: 1000 } as EngineAnalysis);
      assert.equal(ctrl.moveEvaluationDepth, 7);
      progress({ depth: 6, timeMs: 900 } as EngineAnalysis);
      assert.equal(ctrl.moveEvaluationDepth, 7);
      evaluated.push(position);
      return {
        engine: 'test',
        depth: 18,
        nodes: 1,
        nps: 1,
        timeMs: 1,
        score: { redCp: 800 },
        bestMove: 'e10d10',
        lines: [],
      };
    },
  };
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const position = linePositions(fen, ['a1a4'])[1];
  ctrl.addNode(makeXiangqiNode({ ...position, legalMoves: ['e10d10'] }, 'a1a4', '', 0), ctrl.path);
  await internal.adjudicateXiangqi();
  assert.deepEqual(evaluated, [position.fen]);
  assert.equal(ctrl.lastFeedback, 'good');
  assert.equal(ctrl.moveEvaluationDepth, undefined);
  assert.deepEqual(results, []);
  await internal.adjudicateXiangqi();
  assert.deepEqual(evaluated, [position.fen]);
});

test('tactical detours open the meter on acceptance, refund a retry and reset on restart', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  t.mock.timers.tick(0);
  const internal = ctrl as any;
  const line = ['a1a4', 'e10d10', 'a4a5', 'd10e10'];
  const states = fixturePositions(fen, line);
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const { move } = JSON.parse(init!.body as string);
    const step = line.indexOf(move) + 1;
    return Response.json({
      ...states[step],
      legalMoves: line.slice(step, step + 1),
      notation: move,
      chineseNotation: move,
    });
  });
  internal.xiangqiEngine = {
    stop() {},
    evaluate: async (position: string) => {
      const first = position === states[1].fen;
      return {
        ...matingAnalysis(),
        score: { redCp: first ? 400 : 399 },
        bestMove: first ? line[1] : line[3],
        lines: [],
      };
    },
  };
  const reply = async () => {
    t.mock.timers.tick(1000);
    await new Promise<void>(resolve => setImmediate(resolve));
    t.mock.timers.tick(0);
  };
  await internal.playXiangqiUciAt(ctrl.path, line[0]);
  assert.deepEqual(ctrl.panelMove?.allowance, { total: 6, left: 5 });
  await reply();
  assert.deepEqual(ctrl.panelMove?.allowance, { total: 6, left: 5 });
  await internal.playXiangqiUciAt(ctrl.path, line[2]);
  assert.deepEqual(ctrl.panelMove?.allowance, { total: 6, left: 5 });
  await reply();
  assert.equal(ctrl.xiangqiFailure, 'advantageLost');
  assert.deepEqual(ctrl.panelMove?.allowance, { total: 6, left: 4 });
  ctrl.retryFailedMove();
  t.mock.timers.tick(250);
  assert.deepEqual(ctrl.panelMove?.allowance, { total: 6, left: 5 });
  ctrl.retryPuzzle();
  assert.equal(ctrl.panelMove?.allowance, undefined);
  assert.deepEqual(results, [false]);
});

test('a stale deviation evaluation cannot adjudicate the next puzzle', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  const internal = ctrl as any;
  let resolve!: (analysis: EngineAnalysis) => void;
  let evaluations = 0;
  let progress!: (analysis: EngineAnalysis) => void;
  internal.xiangqiEngine = {
    stop() {},
    evaluate: (_fen: string, _history: unknown, onProgress: typeof progress) => {
      progress = onProgress;
      evaluations++;
      return new Promise<EngineAnalysis>(r => {
        resolve = r;
      });
    },
  };
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const position = linePositions(fen, ['a1a4'])[1];
  ctrl.addNode(makeXiangqiNode({ ...position }, 'a1a4', '', 0), ctrl.path);
  const pending = internal.adjudicateXiangqi();
  const resolveOld = resolve;
  assert.equal(ctrl.moveEvaluationDepth, 0);
  ctrl.initiate({ ...opts().data, puzzle: { ...opts().data.puzzle, id: 'next' } });
  progress({ depth: 30 } as EngineAnalysis);
  assert.equal(ctrl.moveEvaluationDepth, undefined);
  resolveOld({ engine: 'test', depth: 18, nodes: 1, nps: 1, timeMs: 1, score: { redCp: 800 }, lines: [] });
  await pending;
  assert.equal(evaluations, 1);
  assert.equal(ctrl.data.puzzle.id, 'next');
  assert.equal(ctrl.lastFeedback, 'init');
  assert.deepEqual(results, []);
});

test('rules requests preserve history and engine errors leave an explicit retry without scoring', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  const internal = ctrl as any;
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const requests: { initialFen: string; moves: string[]; move: string }[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const request = JSON.parse(init!.body as string);
    requests.push(request);
    const positions = linePositions(request.initialFen, [...request.moves, request.move]);
    return new Response(
      JSON.stringify({
        ...positions[positions.length - 1],
        legalMoves: ['e10d10'],

        notation: '',
        chineseNotation: '',
      }),
    );
  });
  t.mock.method(console, 'error', () => {});
  internal.xiangqiEngine = {
    evaluate: async () => {
      throw new Error('offline');
    },
  };
  await internal.playXiangqiUciAt(ctrl.path, 'a1a4');
  assert.equal(ctrl.path, ctrl.initialPath);
  assert.equal(ctrl.xiangqiEngineError, true);
  assert.equal(typeof ctrl.xiangqiRetry, 'function');
  assert.equal(ctrl.mode, 'play');
  assert.deepEqual(results, []);
  internal.xiangqiEngine = {
    evaluate: async (): Promise<EngineAnalysis> => ({
      engine: 'test',
      depth: 18,
      nodes: 1,
      nps: 1,
      timeMs: 1,
      score: { redCp: 800 },
      bestMove: 'e10d10',
      lines: [],
    }),
  };
  await internal.playXiangqiUciAt(ctrl.path, 'a1a4');
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(requests.length, 2, 'retry reuses the validated player position');
  assert.deepEqual(requests[1].moves, ['a1a4']);
  const exported = ctrl.tree;
  assert.equal(exported.root.children[0].uci, 'a1a4');
  assert.equal(exported.root.children[0].children[0].uci, 'e10d10');
  assert.equal(requests[1].initialFen, fen);
  assert.equal(ctrl.lastFeedback, 'good');
  assert.deepEqual(results, []);
});

test('Ls8lj insufficient mating evidence is unscored', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const initial = '4k1b2/4a4/3ab4/3P1P3/9/1N5p1/5n3/4p1C2/4A4/3K2c2 b - - 1 65';
  const options = opts();
  options.data.game.initialFen = initial;
  options.data.puzzle.playback.solutions[0] = ['e3e2', 'b5d4', 'f4d3', 'g3f3', 'g1f1', 'd7c7', 'd3e1'];
  options.data.puzzle.playback.objective = 'mate';
  options.data.puzzle.themes = ['mateIn4'];
  options.data.puzzle.state = { ...options.data.puzzle.state!, fen: initial, turn: 'black', ply: 129 };
  const { ctrl, results } = await readyController(options);
  const internal = ctrl as any;
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const moves = ['e3e2', 'g3f3', 'f4d3', 'b5c3', 'h5g5'];
  const positions = linePositions(initial, moves);
  for (let i = 0; i < moves.length; i++)
    ctrl.addNode(makeXiangqiNode({ ...positions[i + 1], legalMoves: ['f7f8'] }, moves[i], '', 0), ctrl.path);
  internal.xiangqiEngine = {
    evaluate: async (position: string): Promise<EngineAnalysis> => ({
      engine: 'test',
      depth: 18,
      nodes: 1,
      nps: 1,
      timeMs: 1,
      score: { redMate: position === initial ? -4 : -2 },
      bestMove: 'f7f8',
      lines: [],
    }),
  };
  await assert.rejects(internal.adjudicateXiangqi(), /complete winning continuation/);
  assert.equal(internal.xiangqiObjective.allowance, 12);
  assert.deepEqual(results, []);
});

test('an authoritative draw overrides a matching solution without engine evaluation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  options.data.puzzle.playback.solutions[0] = ['a1a2'];
  const { ctrl, results } = await readyController(options);
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  ctrl.addNode(
    makeXiangqiNode({ ...options.data.puzzle.state!, gameResult: '1/2-1/2' }, 'a1a2', '', 0),
    ctrl.path,
  );
  await (ctrl as any).adjudicateXiangqi();
  assert.deepEqual(results, [false]);
});

test('native move identity is independent of sibling insertion order', async () => {
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const state = opts().data.puzzle.state!;
  assert.equal(makeXiangqiNode(state, 'a1a2', 'R9+1').id, 'a1a2');
  assert.equal(makeXiangqiNode(state, 'a1a2', '车九进一').id, 'a1a2');
  assert.notEqual(makeXiangqiNode(state, 'i10i9', '').id, makeXiangqiNode(state, 'i1i2', '').id);
});

// These tests exercise controller contracts with mocked native results. The
// test fixture supplies snapshots; the native rules service adjudicates.
const matingAnalysis = (pvMoves: string[] = []): EngineAnalysis => ({
  engine: 'test',
  depth: 18,
  nodes: 1,
  nps: 1,
  timeMs: 1,
  score: { redMate: 2 },
  bestMove: pvMoves[0],
  lines: [{ multipv: 1, depth: 18, score: { redMate: 2 }, pvMoves, wxfMoves: [] }],
});

function matingReplay(line: string[]): Response {
  const states = fixturePositions(fen, line);
  return Response.json({
    moves: line.slice(1).map((move, i) => ({
      move,
      state: { ...states[i + 2], gameResult: i === line.length - 2 ? '1-0' : '*' },
    })),
  });
}

for (const [kind, ready, due] of [
  ['win', 35, 1000],
  ['win', 1000, 1000],
  ['win', 1735, 1735],
  ['win', 1999, 1999],
  ['escape', 40, 1000],
  ['escape', 1200, 1200],
  ['cp', 1945, 2000],
  ['long', 1950, 2000],
] as const) {
  test(`mate deviation ${kind} at ${ready}ms replies at ${due}ms using the validated state`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 50;
    t.mock.method(performance, 'now', () => now);
    const advance = (ms: number) => {
      now += ms;
      t.mock.timers.tick(ms);
    };
    const options = opts();
    options.pref.animation.duration = 1100;
    options.data.puzzle.playback.objective = 'mate';
    const { ctrl, results } = await readyController(options);
    t.mock.timers.tick(0);
    const internal = ctrl as any;
    const line = ['a1a4', 'e10d10', 'a4a5'];
    const states = fixturePositions(fen, line);
    const request = t.mock.method(globalThis, 'fetch', async (_url, init) => {
      assert.equal(JSON.parse(init!.body as string).move, line[0]);
      return Response.json({
        ...states[1],
        legalMoves: [line[1]],
        notation: line[0],
        chineseNotation: line[0],
      });
    });
    const pending = Promise.withResolvers<EngineAnalysis>();
    let count = 0;
    internal.xiangqiEngine = {
      stop() {},
      evaluate: (
        _fen: string,
        _history: unknown,
        progress: (value: EngineAnalysis) => void,
        probe: unknown,
      ) => {
        count++;
        assert.deepEqual(probe, { remaining: 3, legalMoves: [line[1]], startedAt: 50 });
        progress({ ...matingAnalysis(), score: { redCp: -500 }, timeMs: 10 });
        return pending.promise;
      },
    };
    const work = internal.playXiangqiUciAt(ctrl.path, line[0]);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(count, 1);
    assert.deepEqual(ctrl.moveFeedback, {
      glyph: 'evaluating',
      move: line[0],
      allowance: undefined,
    });
    advance(ready);
    assert.deepEqual(results, []);
    assert.equal(ctrl.node.uci, line[0]);
    const winning = kind === 'win';
    const moves = winning ? line.slice(1) : [line[1]];
    const score = winning
      ? { redMate: 1 }
      : kind === 'escape'
        ? { noMate: 3 }
        : kind === 'long'
          ? { redMate: 5 }
          : { redCp: 800 };
    pending.resolve({
      ...matingAnalysis(moves),
      score,
      timeMs: ready,
      replayed: moves.map((move, i) => ({
        move,
        notation: 'verified',
        chineseNotation: '已核验',
        state: { ...states[i + 2], legalMoves: i === 0 ? [line[2]] : [], gameResult: i ? '1-0' : '*' },
      })),
    });
    await work;
    if (ready < due) {
      advance(due - ready - 1);
      await new Promise<void>(resolve => setImmediate(resolve));
      if (ready < 300) assert.equal(ctrl.feedbackProgress.visible, undefined);
      assert.deepEqual(results, []);
      assert.equal(ctrl.node.uci, line[0]);
      advance(1);
    } else advance(0);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(now - 50, due);
    assert.equal(ctrl.node.uci, line[1]);
    assert.equal(internal.node.notation, 'verified');
    assert.deepEqual(ctrl.moveFeedback, {
      glyph: winning ? 'accepted' : 'failed',
      move: line[0],
      allowance: undefined,
    });
    assert.deepEqual(results, winning ? [] : [false]);
    assert.equal(internal.alternatives.has(line[0]), winning || kind === 'escape');
    if (kind === 'cp') assert.equal(ctrl.xiangqiFailure, 'noMateFound');
    if (kind === 'escape') assert.equal(ctrl.xiangqiFailure, 'forcedMateLost');
    if (kind === 'long') assert.equal(ctrl.xiangqiFailure, 'mateExceedsAllowance');
    if (winning) {
      await internal.playXiangqiUciAt(ctrl.path, line[2]);
      assert.deepEqual(results, [true]);
    }
    assert.equal(request.mock.callCount(), 1);
    assert.equal(count, 1);
  });
}

test('accepted mating continuation supplies replies, hints, and completion without more searches', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  options.data.puzzle.playback.objective = 'mate';
  options.data.puzzle.themes = ['mateIn2'];
  const { ctrl, results } = await readyController(options);
  const internal = ctrl as any;
  const { makeXiangqiNode, nextXiangqiMove } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const accepted = ['a1a4', 'e10d10', 'a4a5', 'd10e10', 'a5e5'];
  const positions = linePositions(fen, accepted);
  let searches = 0;
  internal.xiangqiEngine = {
    evaluate: async () => {
      searches++;
      if (searches > 1) throw new Error('retained continuation must not search');
      return matingAnalysis(accepted.slice(1));
    },
  };
  const validations: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/analysis/variation');
    validations.push(JSON.parse(init!.body as string));
    return matingReplay(accepted);
  });
  for (let i = 0; i < accepted.length; i++) {
    if (i > 0) assert.equal(nextXiangqiMove(ctrl), accepted[i]);
    ctrl.addNode(
      makeXiangqiNode(
        {
          ...positions[i + 1],

          legalMoves: accepted[i + 1] ? [accepted[i + 1]] : [],
          gameResult: i === accepted.length - 1 ? '1-0' : '*',
        },
        accepted[i],
        '',
        0,
      ),
      ctrl.path,
    );
    await internal.adjudicateXiangqi();
    assert.deepEqual(ctrl.moveFeedback, {
      glyph: 'accepted',
      move: accepted[i - (i % 2)],
      allowance: { total: 4, left: 3 - Math.floor(i / 2) },
    });
  }
  assert.equal(searches, 1);
  assert.deepEqual(validations, [
    {
      initialFen: fen,
      moves: accepted.slice(0, 1),
      variation: accepted.slice(1),
      ruleset: 'unrestricted-v1',
    },
  ]);
  assert.equal(internal.xiangqiObjective.allowance, 4);
  assert.ok(ctrl.solutions.at(accepted)?.complete);
  assert.deepEqual(results, [true]);
});

test('failed mating deviations and evaluation errors preserve the accepted continuation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  options.data.puzzle.playback.objective = 'mate';
  options.data.puzzle.themes = ['mateIn2'];
  const { ctrl, results } = await readyController(options);
  const internal = ctrl as any;
  const { makeXiangqiNode, nextXiangqiMove } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const accepted = ['a1a4', 'e10d10', 'a4a5'];
  const positions = linePositions(fen, accepted);
  let analysis = matingAnalysis(accepted.slice(1));
  internal.xiangqiEngine = { evaluate: async () => analysis };
  t.mock.method(globalThis, 'fetch', async () => matingReplay(accepted));
  ctrl.addNode(makeXiangqiNode({ ...positions[1], legalMoves: ['e10d10'] }, 'a1a4', '', 0), ctrl.path);
  await internal.adjudicateXiangqi();
  ctrl.addNode(makeXiangqiNode(positions[2], 'e10d10', '', 0), ctrl.path);
  await internal.adjudicateXiangqi();
  const path = ctrl.path;
  const deviation = linePositions(positions[2].fen, ['a4a6'])[1];
  analysis = matingAnalysis();
  ctrl.addNode(makeXiangqiNode(deviation, 'a4a6', '', 0), path);
  await assert.rejects(internal.adjudicateXiangqi(), /complete winning continuation/);
  ctrl.jump(path);
  assert.equal(nextXiangqiMove(ctrl), 'a4a5');
  assert.ok(ctrl.solutions.at(accepted)?.complete);
  assert.deepEqual(results, []);
  internal.xiangqiEngine = {
    evaluate: async () => {
      throw new Error('timeout');
    },
  };
  ctrl.addNode(makeXiangqiNode(deviation, 'a4a6', '', 1), path);
  await assert.rejects(internal.adjudicateXiangqi(), /timeout/);
  assert.ok(ctrl.solutions.at(accepted)?.complete);
});

test('a stale continuation validation cannot replace the next puzzle solution', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  options.data.puzzle.playback.objective = 'mate';
  options.data.puzzle.themes = ['mateIn2'];
  const { ctrl, results } = await readyController(options);
  const internal = ctrl as any;
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const position = linePositions(fen, ['a1a4'])[1];
  let resolve!: (response: Response) => void;
  let requested!: () => void;
  const requestStarted = new Promise<void>(r => {
    requested = r;
  });
  t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise<Response>(r => {
        resolve = r;
        requested();
      }),
  );
  const variation = ['e10d10', 'a4a6'];
  internal.xiangqiEngine = { stop() {}, evaluate: async () => matingAnalysis(variation) };
  ctrl.addNode(makeXiangqiNode({ ...position, legalMoves: ['e10d10'] }, 'a1a4', '', 0), ctrl.path);
  const pending = internal.adjudicateXiangqi();
  await requestStarted;
  ctrl.initiate({ ...opts().data, puzzle: { ...opts().data.puzzle, id: 'next' } });
  resolve(matingReplay(['a1a4', ...variation]));
  await pending;
  assert.ok(ctrl.solutions.at(opts().data.puzzle.playback.solutions[0])?.complete);
  assert.deepEqual(results, []);
});

test('explicit objective metadata starts both puzzle types without engine analysis', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const objective of ['mate', 'tactic'] as const) {
    const options = opts();
    options.data.puzzle.playback.objective = objective;
    const search = t.mock.method(XiangqiPuzzleEngine.prototype, 'evaluate', async () => {
      assert.fail('saved objective must not search');
    });
    const { ctrl } = await readyController(options);
    assert.equal(ctrl.xiangqiEvaluating, false);
    assert.equal((ctrl as any).xiangqiObjective.mate, objective === 'mate');
    assert.equal(ctrl.boardSetup().canMove, true);
    assert.equal(search.mock.callCount(), 0);
    search.mock.restore();
  }
});

test('a failed hint stays rated until a retry displays a legal move', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl } = await readyController();
  // The initial board jump clears hints. Finish it before requesting one.
  t.mock.timers.tick(0);
  t.mock.method(ctrl.solutions, 'next', () => undefined);
  t.mock.method(console, 'error', () => {});
  let searches = 0;
  t.mock.method(XiangqiPuzzleEngine.prototype, 'evaluate', async () => ({
    engine: 'test',
    depth: 18,
    nodes: 1,
    nps: 1,
    timeMs: 1,
    score: { redCp: 800 },
    lines: [],
    bestMove: ++searches === 1 ? 'e10d10' : 'a1a2',
  }));
  ctrl.toggleHint();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.showHint(), false);
  assert.equal(ctrl.hintHasBeenShown(), false);
  assert.equal(ctrl.canRetry(), true);
  ctrl.retryFailedMove();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.showHint(), true);
  assert.equal(ctrl.nextSolutionMove(), 'a1a2');
  assert.equal(ctrl.hintHasBeenShown(), true);
  assert.equal(ctrl.canRetry(), false);
  ctrl.toggleHint();
  assert.equal(ctrl.showHint(), false);
  assert.equal(ctrl.hintHasBeenShown(), true);
  assert.equal(searches, 2);
});

test('move allowance retry clears the attempt while preserving the rated result and next puzzle', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController();
  const internal = ctrl as any;
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const state = { ...linePositions(fen, ['a1a4'])[1] };
  ctrl.addNode(makeXiangqiNode(state, 'a1a4', '', 0), ctrl.path);
  const failedPath = ctrl.path;
  const next = ctrl.next;
  const objective = internal.xiangqiObjective;
  ctrl.resultSent = true;
  ctrl.hintHasBeenShown(true);
  ctrl.xiangqiFailure = 'moveAllowanceExceeded';
  ctrl.applyProgress('fail');
  assert.equal(ctrl.path, failedPath);
  assert.equal(ctrl.boardSetup().canMove, false);
  ctrl.toggleHint();
  assert.equal(ctrl.showHint(), false);
  const request = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('exhausted attempts cannot submit another move');
  });
  await internal.playXiangqiUciAt(ctrl.path, 'e10d10');
  assert.equal(request.mock.callCount(), 0);
  const generation = internal.xiangqiGeneration;
  ctrl.retryPuzzle();
  assert.ok(internal.xiangqiGeneration > generation);
  assert.equal(ctrl.path, ctrl.initialPath);
  assert.equal(ctrl.initialNode.children.length, 0);
  assert.ok(ctrl.solutions.at(ctrl.data.puzzle.playback.solutions[0])?.complete);
  assert.equal(ctrl.mode, 'try');
  assert.equal(ctrl.lastFeedback, 'init');
  assert.equal(ctrl.xiangqiFailure, undefined);
  assert.equal(ctrl.resultSent, true);
  assert.equal(ctrl.hintHasBeenShown(), true);
  assert.equal(ctrl.next, next);
  assert.equal(internal.xiangqiObjective, objective);
  assert.equal(ctrl.boardSetup().canMove, true);
  ctrl.addNode(makeXiangqiNode(state, 'a1a4', '', 0), ctrl.path);
  ctrl.applyProgress('win');
  assert.equal(ctrl.solvedMoves, 1);
  assert.deepEqual(results, [false]);
  ctrl.jump(ctrl.initialPath);
  assert.equal(ctrl.solvedMoves, 1, 'review navigation must not change the solve statistics');
});

test('proved failures show the defense and grade together at 1000ms and retry both plies', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(performance, 'now', () => 0);
  const options = opts();
  options.pref.animation.duration = 250;
  options.data.puzzle.playback.objective = 'mate';
  const { ctrl, results } = await readyController(options);
  t.mock.timers.tick(500);
  const internal = ctrl as any;
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const positions = linePositions(fen, ['a1a4', 'e10d10']);
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    requests.push(body.move);
    const index = body.moves.length + 1;
    return new Response(
      JSON.stringify({
        ...positions[index],
        legalMoves: ['e10d10'],
        notation: body.move,
        chineseNotation: body.move,
      }),
    );
  });
  let searches = 0;
  internal.xiangqiEngine = {
    stop() {},
    evaluate: async () => {
      searches++;
      return { ...matingAnalysis(['e10d10']), depth: 6, score: { noMate: 3 } };
    },
  };
  ctrl.lastFeedback = 'good';
  ctrl.xiangqiBestMove = false;
  await internal.playXiangqiUciAt(ctrl.path, 'a1a4');
  assert.equal(ctrl.lastFeedback, 'init', 'a rejected move must not retain previous success feedback');
  assert.deepEqual(results, []);
  assert.equal(ctrl.xiangqiFailure, undefined);
  t.mock.timers.tick(999);
  assert.deepEqual(requests, ['a1a4', 'e10d10']);
  assert.equal(ctrl.node.uci, 'a1a4');
  assert.deepEqual(results, []);
  t.mock.timers.tick(1);
  await new Promise<void>(r => setImmediate(r));
  assert.deepEqual(requests, ['a1a4', 'e10d10']);
  assert.equal(ctrl.xiangqiFailure, 'forcedMateLost');
  assert.equal(ctrl.node.uci, 'e10d10');
  assert.equal(ctrl.panelMove?.allowance, undefined, 'a direct failure never starts the meter');
  assert.deepEqual(results, [false]);
  const animations: unknown[] = [];
  ctrl.ground({
    element: document.createElement('div'),
    display: (_position: unknown, transition: unknown) => animations.push(transition),
    setPresentation() {},
    setInteraction() {},
    presentTransition() {},
    playPremove() {},
    select() {},
    cancelPremove() {},
    setMarks() {},
  } as any);
  ctrl.retryFailedMove();
  assert.equal(ctrl.node.uci, 'a1a4');
  assert.deepEqual(animations[0], { kind: 'backward', effects: [] });
  assert.equal(ctrl.boardSetup().canMove, false);
  t.mock.timers.tick(249);
  assert.equal(ctrl.node.uci, 'a1a4');
  t.mock.timers.tick(1);
  assert.deepEqual(animations[1], { kind: 'backward', effects: [] });
  assert.equal(ctrl.path, ctrl.initialPath);
  assert.equal(ctrl.mode, 'try');
  assert.equal(ctrl.xiangqiFailure, undefined);
  assert.equal(ctrl.initialNode.children.length, 0);
  assert.equal(ctrl.moveFeedback, undefined);
  await internal.playXiangqiUciAt(ctrl.path, 'a1a4');
  assert.equal(searches, 1, 'retry reuses the completed decision');
  ctrl.resultSent = true;
  ctrl.retryPuzzle();
  await internal.playXiangqiUciAt(ctrl.path, 'a1a4');
  assert.equal(searches, 1, 'restart reuses the completed decision');
  assert.equal(ctrl.initialNode.children.length, 1, 'no retry variations');
  animations.length = 0;
  ctrl.jump(ctrl.initialPath);
  assert.deepEqual(animations[0], { kind: 'backward', effects: [] });
  ctrl.jump(ctrl.initialPath + ctrl.initialNode.children[0].id);
  assert.deepEqual(animations[1], { kind: 'forward' }, 'forward navigation uses the normal animation');
});

test('saved root alternatives use no engine and reveal every nested variation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  const lines = [
    ['a1a2', 'e10d10', 'a2a3'],
    ['a1a2', 'e10d10', 'a2a4'],
    ['a1a5', 'e10d10', 'a5a6'],
  ];
  options.data.puzzle.playback = { objective: 'mate', solutions: lines };
  const { ctrl } = await readyController(options);
  t.mock.timers.tick(0);
  const internal = ctrl as any;
  internal.xiangqiEngine = {
    stop() {},
    evaluate: async () => assert.fail('saved alternatives must not search'),
  };
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    if (body.variation)
      return new Response(
        JSON.stringify({
          moves: body.variation.map((move: string, i: number) => ({
            move,
            notation: move,
            chineseNotation: move,
            state: linePositions(body.initialFen, [...body.moves, ...body.variation.slice(0, i + 1)]).at(-1)!,
          })),
        }),
      );
    const moves = [...body.moves, body.move];
    const position = linePositions(body.initialFen, moves).at(-1)!;
    return new Response(JSON.stringify({ ...position, notation: body.move, chineseNotation: body.move }));
  });
  await internal.playXiangqiUciAt(ctrl.path, 'a1a5');
  assert.equal(ctrl.xiangqiBestMove, true);
  assert.equal(ctrl.moveFeedback?.glyph, 'published');
  assert.equal(ctrl.moveFeedback?.allowance, undefined);
  assert.equal(ctrl.lastFeedback, 'good');
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  ctrl.applyProgress('fail');
  await ctrl.viewSolution();
  const root = ctrl.initialNode;
  assert.equal(root.children.length, 2);
  const a = root.children.find(node => node.uci === 'a1a2')!;
  assert.deepEqual(a.children[0].children.map(node => node.uci).sort(), ['a2a3', 'a2a4']);
  const b = root.children.find(node => node.uci === 'a1a5')!;
  assert.equal(b.children[0].children[0].uci, 'a5a6');
});

for (const [preference, duration] of [
  [0, 0],
  [120, 150],
  [250, 300],
  [500, 450],
])
  test(`a draw is announced after the ${duration}ms defense`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    t.mock.method(performance, 'now', () => 0);
    const options = opts();
    options.pref.animation.duration = preference;
    const { ctrl, results } = await readyController(options);
    t.mock.timers.tick(500);
    const internal = ctrl as any;
    ctrl.data.puzzle.solutionStates[2] = {
      ...ctrl.data.puzzle.solutionStates[2],
      gameResult: '1/2-1/2',
    };
    t.mock.method(globalThis, 'fetch', async () => assert.fail('published defense must play offline'));
    await internal.playXiangqiUciAt(ctrl.path, 'a1a2');
    t.mock.timers.tick(1000);
    await new Promise<void>(r => setImmediate(r));
    assert.equal(ctrl.node.uci, 'e10d10');
    if (duration) {
      assert.deepEqual(results, []);
      t.mock.timers.tick(duration - 1);
      assert.deepEqual(results, []);
      t.mock.timers.tick(1);
    }
    assert.equal(ctrl.xiangqiFailure, 'lineDrawn');
    assert.deepEqual(results, [false]);
    ctrl.retryFailedMove();
    if (duration) {
      assert.equal(ctrl.node.uci, 'a1a2');
      t.mock.timers.tick(250);
    }
    assert.equal(ctrl.path, ctrl.initialPath);
  });

test('Solution replaces source history and attempts with only published branches, preserving rules history', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { fixturePositions: linePositions } = await import('./positionFixtures.ts');
  const { makeXiangqiNode } = await import('../src/xiangqi.ts');
  const options = opts();
  const sourceFen = fen.replace(' w ', ' b ');
  options.data.game.initialFen = sourceFen;
  options.data.game.moves = ['e10d10'];
  const position = linePositions(sourceFen, options.data.game.moves)[1];
  options.data.puzzle.state = { ...position };
  options.data.puzzle.playback.solutions = [
    ['a1a2', 'd10e10', 'a2a3'],
    ['a1a4', 'd10e10', 'a4a5'],
  ];
  const { ctrl } = await readyController(options);
  t.mock.timers.tick(0);
  ctrl.addNode(makeXiangqiNode(linePositions(position.fen, ['a1a6'])[1], 'a1a6', '', 0), ctrl.path);
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const body = JSON.parse(init!.body as string);
    assert.equal(body.initialFen, sourceFen);
    assert.equal(body.moves[0], 'e10d10');
    return new Response(
      JSON.stringify({
        moves: body.variation.map((move: string, i: number) => ({
          move,
          notation: move,
          chineseNotation: move,
          state: linePositions(sourceFen, [...body.moves, ...body.variation.slice(0, i + 1)]).at(-1)!,
        })),
      }),
    );
  });
  ctrl.applyProgress('fail');
  await ctrl.viewSolution();
  assert.equal(ctrl.tree.root.fen, position.fen);
  assert.equal(ctrl.tree.root.uci, undefined);
  assert.equal(ctrl.initialPath, '');
  assert.equal(ctrl.path, '');
  assert.deepEqual(
    ctrl.tree.root.children.map(node => node.uci),
    ['a1a2', 'a1a4'],
  );
  assert.equal(ctrl.boardSetup().canMove, false);
  const { MoveTreeView } = await import('lib/treeView');
  const moves = document.createElement('div');
  const view = new MoveTreeView({
    element: moves,
    tree: () => ctrl.tree,
    activePath: () => ctrl.path,
    notationLayout: () => 'two-column',
    navigate: ctrl.userJump,
    preset: 'readonly',
  });
  view.render({ scrollToActive: false });
  // Direct selection must work in reverse order too, without first replaying ancestors.
  for (const button of [...moves.querySelectorAll<HTMLButtonElement>('button[data-path]')].reverse()) {
    button.click();
    assert.equal(ctrl.path, button.dataset.path);
    assert.equal(ctrl.node.fen, ctrl.tree.nodeAtPath(button.dataset.path!).fen);
  }
  ctrl.completed = true;
  ctrl.retryPuzzle();
  assert.equal(ctrl.initialNode.fen, position.fen);
  assert.equal(ctrl.initialNode.children.length, 0);
  assert.equal(ctrl.viewingSolution, false);
});

test('Solution is navigable while an alternative loads and Restart cancels the request', async t => {
  const options = opts();
  options.data.puzzle.id = 'batch-cancel';
  options.data.puzzle.playback.solutions.push(['a1a3', 'e10d10', 'a3a4']);
  const { ctrl } = await readyController(options);
  ctrl.completed = true;
  let signal: AbortSignal | undefined;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests++;
    assert.equal(url, '/api/analysis/variation');
    assert.deepEqual(JSON.parse(init!.body as string).variation, options.data.puzzle.playback.solutions[1]);
    signal = init!.signal as AbortSignal;
    return new Promise<Response>((_resolve, reject) =>
      signal!.addEventListener('abort', () => reject(signal!.reason)),
    );
  });
  const work = ctrl.viewSolution();
  assert.equal(ctrl.canUseActions(), true);
  assert.equal(ctrl.canViewSolution(), false);
  assert.equal(ctrl.viewingSolution, true);
  ctrl.userJump('a1a2');
  assert.equal(ctrl.path, 'a1a2');
  ctrl.retryPuzzle();
  await work;
  assert.equal(requests, 1);
  assert.equal(signal!.aborted, true);
  assert.equal(ctrl.viewingSolution, false);
  assert.equal(ctrl.initialNode.children.length, 0);
  assert.equal((ctrl as any).xiangqiBusy, false);
});

test('Solution opens after a loss without fetch, a ready engine or modern AbortSignal helpers', async t => {
  const options = opts();
  options.data.puzzle.playback.solutions = [['a1a7']];
  options.data.puzzle.solutionLabels = [{ notation: 'R9+6', chineseNotation: '車九進六' }];
  const { ctrl, results } = await readyController(options);
  ctrl.applyProgress('fail');
  ctrl.resultSent = true;
  ctrl.engineStatus = { state: 'error', error: 'unavailable' };
  const fetch = t.mock.method(globalThis, 'fetch', () => Promise.reject(new Error('offline')));
  t.mock.method(AbortSignal, 'any', () => assert.fail('abort composition unavailable'));
  t.mock.method(AbortSignal, 'timeout', () => assert.fail('abort timeout unavailable'));
  await ctrl.viewSolution();
  ctrl.userJump('a1a7');
  assert.equal(ctrl.node.fen, ctrl.data.puzzle.solutionStates[1].fen);
  assert.equal(ctrl.node.notation, 'R9+6');
  assert.equal(ctrl.node.chineseNotation, '車九進六');
  assert.equal(fetch.mock.callCount(), 0);
  assert.deepEqual(results, [false]);
  assert.equal(ctrl.xiangqiEngineError, false);
  assert.equal(ctrl.viewingSolution, true);
});

test('an unavailable branch can be retried without losing the main line, siblings or cursor', async t => {
  const options = opts();
  options.data.puzzle.playback.solutions = [['a1a2'], ['a1a8'], ['a1a9']];
  const { ctrl } = await readyController(options);
  ctrl.completed = true;
  t.mock.method(console, 'warn', () => {});
  const requested: string[] = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const { variation } = JSON.parse(init!.body as string);
    const [move] = variation;
    requested.push(move);
    if (requested.length === 1) throw new Error('offline');
    return Response.json({
      moves: [{ move, notation: move, chineseNotation: move, state: fixturePositions(fen, variation)[1] }],
    });
  });
  await ctrl.viewSolution();
  assert.deepEqual(requested, ['a1a8', 'a1a9']);
  assert.equal(ctrl.canUseActions(), true);
  assert.equal(ctrl.canRetry(), true);
  assert.equal(ctrl.xiangqiEngineError, false);
  assert.equal(ctrl.solutionBranchesUnavailable, true);
  ctrl.userJump('a1a9');
  ctrl.retryFailedMove();
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.path, 'a1a9');
  assert.equal(ctrl.tree.pathExists('a1a8'), true);
  assert.equal(ctrl.tree.root.children[0].uci, 'a1a2');
  assert.equal(ctrl.solutionBranchesUnavailable, false);
  assert.equal(ctrl.canRetry(), false);
  assert.equal(fetch.mock.callCount(), 3);
});

test('an alternative timing out leaves the selected solution move and the recorded result intact', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const options = opts();
  options.data.puzzle.playback.solutions.push(['a1a6']);
  const { ctrl, results } = await readyController(options);
  ctrl.applyProgress('fail');
  ctrl.resultSent = true;
  t.mock.method(console, 'warn', () => {});
  t.mock.method(
    globalThis,
    'fetch',
    (_url, init) =>
      new Promise<Response>((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () => reject(new Error('timeout'))),
      ),
  );
  const loading = ctrl.viewSolution();
  ctrl.userJump('a1a2/e10d10/a2a3');
  t.mock.timers.tick(15_000);
  await loading;
  assert.equal(ctrl.node.fen, ctrl.data.puzzle.solutionStates.at(-1)!.fen);
  assert.equal(ctrl.canRetry(), true);
  assert.equal(ctrl.xiangqiEngineError, false);
  assert.deepEqual(results, [false]);
});

test('blind notation follows solver eligibility, input legality and defender timing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController(optionsWithSourceHistory());
  t.mock.timers.tick(0);
  ctrl.data.puzzle.solutionStates[2].legalMoves = ['a2a3'];
  const start = ctrl.path;
  ctrl.userJump('');
  await ctrl.submitNotation('a1a2');
  assert.equal(ctrl.path, '');
  ctrl.userJump(start);
  await ctrl.submitNotation('a1a9');
  assert.equal(ctrl.path, start);
  assert.equal(String(ctrl.notationError), 'nvui.invalidMove');
  await ctrl.submitNotation('A1A2');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.notationError, undefined);
  assert.equal(ctrl.node.uci, 'a1a2');
  await ctrl.submitNotation('e10d10');
  assert.equal(ctrl.node.uci, 'a1a2');
  t.mock.timers.tick(1000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.node.uci, 'e10d10');
  const post = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const data = JSON.parse(String(init?.body));
    assert.equal(data.notation, 'R9+1');
    assert.equal(data.moves.at(-1), 'e10d10');
    return new Response(JSON.stringify({ move: 'a2a3' }));
  });
  await ctrl.submitNotation('R9+1');
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(post.mock.callCount(), 1);
  assert.deepEqual(results, [true]);
});

test('a blind lookup cannot outlive navigation or release another puzzle’s pending input', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { ctrl, results } = await readyController(optionsWithSourceHistory());
  t.mock.timers.tick(0);
  const start = ctrl.path;
  const requests: { resolve: (response: Response) => void; signal?: AbortSignal | null }[] = [];
  t.mock.method(
    globalThis,
    'fetch',
    async (_url, init) => new Promise<Response>(resolve => requests.push({ resolve, signal: init?.signal })),
  );
  const first = ctrl.submitNotation('R9+1');
  await ctrl.submitNotation('a1a2');
  assert.equal(ctrl.path, start);
  ctrl.userJump('');
  ctrl.userJump(start);
  assert.equal(ctrl.resolvingNotation, false);
  assert.equal(requests[0].signal?.aborted, true);
  const second = ctrl.submitNotation('R9+1');
  requests[0].resolve(Response.json({ move: 'a1a2' }));
  await first;
  assert.equal(ctrl.resolvingNotation, true);
  assert.equal(ctrl.path, start);
  const next = withPositions(optionsWithSourceHistory()).data;
  next.puzzle.id = 'next';
  ctrl.initiate(next);
  assert.equal(ctrl.resolvingNotation, false);
  requests[1].resolve(new Response('{}', { status: 400 }));
  await second;
  assert.equal(ctrl.notationError, undefined);
  assert.equal(ctrl.path, start);
  assert.deepEqual(results, []);
});
