import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init } from 'snabbdom';

import { XIANGQI_START_FEN } from 'lib/game/xiangqi';
import { pubsub } from 'lib/pubsub';

import { useEnglishSiteStrings } from '../../.test/englishSite.mts';
import type { RoundData } from '../src/interfaces';

async function confirmation(t: import('node:test').TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Object.assign(globalThis, {
    location: window.location,
    $: () => ({ toggleClass() {}, hasClass: () => false }),
  });
  t.mock.module('voice', { namedExports: { makeVoiceMove() {} } });
  t.mock.module('lib/permalog', { namedExports: { log() {} } });
  Object.assign(site, { powertip: {}, sound: { play() {}, saySan() {}, speech: () => false } });
  const { default: Controller } = await import('../src/ctrl');
  const data = {
    game: {
      id: 'round001',
      status: { id: 20, name: 'started' },
      turns: 2,
      variant: { key: 'standard' },
      speed: 'correspondence',
      player: 'white',
    },
    player: { color: 'white', id: 'seat' },
    opponent: { color: 'black' },
    moveRevision: 7,
    pref: { submitMove: true },
    steps: [1, 2].map(ply => ({ ply, fen: XIANGQI_START_FEN })),
  } as unknown as RoundData;
  const send = t.mock.fn();
  let displays = 0;
  const ctrl = new Controller({ data, socketSend: send, noab: true, onChange() {} }, () => {});
  ctrl.board = {
    element: document.createElement('div'),
    select() {},
    presentTransition() {},
    setPresentation() {},
    cancelPremove() {},
    cancelInput() {},
    position: () => ({ active: data.game.player === 'white' ? 'red' : 'black' }),
    display() {
      displays++;
    },
    setInteraction() {},
  } as unknown as typeof ctrl.board;

  return { ctrl, send, displays: () => displays };
}

test('a mounted pass confirmation follows the replacement move and ignores retained controls', async t => {
  const { ctrl, send } = await confirmation(t);
  useEnglishSiteStrings(t);
  const { renderQuestion } = await import('../src/view/table');
  const patch = init([attributesModule]);
  const host = document.createElement('section');
  const mount = document.createElement('div');
  host.append(mount);
  let tree = patch(mount, h('div'));
  const propose = (from: string, to: string) => {
    ctrl.onBoardMove({ from, to, premove: false, controlKey: false });
    tree = patch(tree, h('div', [renderQuestion(ctrl).promptVNode!]));
    return host.querySelector<HTMLAnchorElement>('.yes')!;
  };
  for (const accept of [false, true]) {
    const old = propose('e2', 'e2');
    const yes = propose('h1', 'g3');
    old.click();
    assert.equal(send.mock.callCount(), 0);
    assert.equal(ctrl.toSubmit?.u, 'h1g3');
    if (accept) {
      yes.click();
      yes.click();
    } else host.querySelector<HTMLAnchorElement>('.no')!.click();
    assert.equal(ctrl.toSubmit, undefined);
  }
  assert.equal(send.mock.callCount(), 1);
  assert.equal(send.mock.calls[0].arguments[1].u, 'h1g3');
});

test('a forecast notification during notebook loading is reconciled before the switch is shown', async t => {
  const { ctrl } = await confirmation(t);
  const sync = t.mock.fn(async (version?: number) => {
    assert.equal(ctrl.analysisActive, false);
    assert.equal(version, 12);
  });
  ctrl.board.cancelPremove = () => {};
  ctrl.gameAnalysis = { refresh: async () => {}, syncForecasts: sync } as unknown as typeof ctrl.gameAnalysis;
  const opening = ctrl.toggleGameAnalysis();
  ctrl.syncForecasts(12);
  ctrl.syncForecasts();
  ctrl.syncForecasts(11);
  await opening;
  assert.equal(ctrl.analysisActive, true);
  assert.equal(sync.mock.callCount(), 1);
});

test('an authoritative recovery advances the open notebook only when the recorded position changed', async t => {
  const { ctrl, send } = await confirmation(t);
  const refresh = t.mock.fn(async () => {});
  const queue = t.mock.fn(async () => {});
  ctrl.gameAnalysis = {
    refresh,
    syncForecasts: queue,
    follows: () => true,
  } as unknown as typeof ctrl.gameAnalysis;
  ctrl.analysisActive = true;
  ctrl.reload(structuredClone(ctrl.data), true);
  assert.equal(refresh.mock.callCount(), 0);
  assert.equal(queue.mock.callCount(), 1);
  const snapshot = structuredClone(ctrl.data);
  snapshot.moveRevision += 2;
  snapshot.game.turns += 2;
  snapshot.steps.push(
    { ply: 3, uci: 'h3e3', san: 'C2=5', fen: XIANGQI_START_FEN },
    { ply: 4, uci: 'b10c8', san: 'h8+7', fen: XIANGQI_START_FEN },
  );
  ctrl.reload(snapshot, true);
  assert.equal(ctrl.ply, 4);
  assert.equal(refresh.mock.callCount(), 1);
  assert.equal(queue.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 0);
});

test('a missed deviation returns to live play and never sends the planned response', async t => {
  const { ctrl, send } = await confirmation(t);
  const close = t.mock.fn(async () => true);
  const refresh = t.mock.fn(async () => {});
  ctrl.gameAnalysis = {
    refresh,
    close,
    follows: (ply: number) => ply !== 4,
    localReply: () => 'b1c3',
  } as unknown as typeof ctrl.gameAnalysis;
  ctrl.analysisActive = true;
  const snapshot = structuredClone(ctrl.data);
  snapshot.moveRevision += 2;
  snapshot.game.turns += 2;
  snapshot.steps.push(
    { ply: 3, uci: 'h3e3', san: 'C2=5', fen: XIANGQI_START_FEN },
    { ply: 4, uci: 'h10g8', san: 'h2+3', fen: XIANGQI_START_FEN },
  );
  ctrl.reload(snapshot, true);
  assert.equal(ctrl.analysisActive, false);
  assert.equal(close.mock.callCount(), 1);
  assert.equal(refresh.mock.callCount(), 0);
  assert.equal(send.mock.callCount(), 0);
});

for (const { scenario, rewind, matches, delivered, account, open, replayed } of [
  { scenario: 'missed first-move deviation' },
  { scenario: 'matching guest continuation', matches: true },
  { scenario: 'live first-move deviation', delivered: true },
  { scenario: 'matching account continuation', matches: true, account: true },
  { scenario: 'rewind with the panel closed', rewind: true },
  { scenario: 'rewind with the panel open', rewind: true, open: true },
  { scenario: 'rewind and replay to the same FEN', matches: true, replayed: true },
  { scenario: 'live replay overtakes the takeback snapshot', matches: true, replayed: true, delivered: true },
]) {
  test('a guest reply requires uninterrupted play along the plan: ' + scenario, async t => {
    const { ctrl, send } = await confirmation(t);
    const { GameNotebook } = await import('../../analyse/src/gameNotebook');
    const step = (ply: number, uci: string, fen: string) => ({ ply, uci, san: uci, fen });
    const first = step(1, 'c4c5', 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/2P6/P3P1P1P/1C5C1/9/RNBAKABNR b - - 0 1');
    const second = step(2, 'c7c6', 'rnbakabnr/9/1c5c1/p3p1p1p/2p6/2P6/P3P1P1P/1C5C1/9/RNBAKABNR w - - 0 2');
    const planned = [
      step(3, 'h3e3', 'rnbakabnr/9/1c5c1/p3p1p1p/2p6/2P6/P3P1P1P/1C2C4/9/RNBAKABNR b - - 1 2'),
      step(4, 'b10c8', 'r1bakabnr/9/1cn4c1/p3p1p1p/2p6/2P6/P3P1P1P/1C2C4/9/RNBAKABNR w - - 2 3'),
      step(5, 'h1g3', 'r1bakabnr/9/1cn4c1/p3p1p1p/2p6/2P6/P3P1P1P/1C2C1N2/9/RNBAKAB1R b - - 3 3'),
    ];

    ctrl.data.steps = [{ ply: 0, fen: XIANGQI_START_FEN }, first, second] as RoundData['steps'];
    ctrl.data.moveRevision = 2;
    ctrl.board.playPremove = () => true;
    // Red must play the first step manually. Only the third is an automatic reply.
    const notebook = new GameNotebook({
      data: { game: structuredClone(ctrl.data.game) },
    } as ConstructorParameters<typeof GameNotebook>[0]);
    const active = [planned];
    Object.assign(notebook, {
      guestKey: account ? undefined : 'guest-notebook:round001:white',
      forecasts: active,
      staged: active,
      canForecast: true,
      onMyTurn: true,
    });
    ctrl.gameAnalysis = Object.assign(notebook, {
      close: async () => true,
      refresh: async () => {},
    }) as unknown as typeof ctrl.gameAnalysis;
    ctrl.analysisActive = !!open;
    const third = matches
      ? planned[0]
      : step(3, 'b3e3', 'rnbakabnr/9/1c5c1/p3p1p1p/2p6/2P6/P3P1P1P/4C2C1/9/RNBAKABNR b - - 1 2');
    const recover = t.mock.method(ctrl.socket, 'recover', () => {});
    const receive = (s: typeof first, advance = 1) =>
      ctrl.apiMove({
        ...s,
        moveRevision: ctrl.data.moveRevision + advance,
        dests: '',
      } as import('../src/interfaces').ApiMove);
    if (delivered) {
      receive(third, replayed ? 3 : 1);
      assert.equal(recover.mock.callCount(), replayed ? 1 : 0);
      if (replayed) {
        assert.equal(ctrl.lastPly(), 2);
        assert.deepEqual(notebook.forecasts, []);
      }
    }
    if (!delivered || replayed) {
      const snapshot = structuredClone(ctrl.data);
      if (rewind) snapshot.steps.pop();
      else snapshot.steps.push(third);
      snapshot.game.turns = rewind ? 1 : 3;
      snapshot.game.player = 'black';
      snapshot.moveRevision += replayed ? 3 : 1;
      ctrl.reload(snapshot, true);
    }
    t.mock.timers.tick(1);
    const sent = () => send.mock.calls.filter(c => c.arguments[0] === 'move').map(c => c.arguments[1].u);
    assert.deepEqual(sent(), []);
    receive(
      rewind
        ? step(2, 'g7g6', 'rnbakabnr/9/1c5c1/p1p1p3p/6p2/2P6/P3P1P1P/1C5C1/9/RNBAKABNR w - - 0 2')
        : matches
          ? planned[1]
          : step(4, 'b10c8', 'r1bakabnr/9/1cn4c1/p3p1p1p/2p6/2P6/P3P1P1P/4C2C1/9/RNBAKABNR w - - 2 3'),
    );
    t.mock.timers.tick(1);
    assert.deepEqual(sent(), matches && !account && !replayed ? ['h1g3'] : []);
    assert.deepEqual(notebook.staged, [planned]);
  });
}

test('a discontinuous live ply cannot append a phantom step or submit a pending confirmation', async t => {
  const { ctrl, send, displays } = await confirmation(t);
  const recover = t.mock.method(ctrl.socket, 'recover', () => {});
  ctrl.onBoardMove({ from: 'h3', to: 'e3', premove: false, controlKey: false });
  assert.ok(ctrl.toSubmit);
  const prior = structuredClone(ctrl.data);
  ctrl.apiMove({
    ply: 4,
    moveRevision: prior.moveRevision + 2,
    uci: 'b10c8',
    san: 'h8+7',
    fen: XIANGQI_START_FEN,
    dests: '',
  } as import('../src/interfaces').ApiMove);
  assert.deepEqual(ctrl.data, prior);
  assert.equal(ctrl.toSubmit, undefined);
  assert.equal(displays(), 1);
  assert.equal(recover.mock.callCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(send.mock.callCount(), 0);
});

test('spectators accept a consecutive live move without a player revision in their initial snapshot', async t => {
  const { ctrl } = await confirmation(t);
  ctrl.data.player.spectator = true;
  Reflect.deleteProperty(ctrl.data, 'moveRevision');
  const recover = t.mock.method(ctrl.socket, 'recover', () => {});
  ctrl.apiMove({
    ply: 3,
    moveRevision: 5,
    uci: 'h3e3',
    san: 'C2=5',
    fen: XIANGQI_START_FEN,
    dests: '',
  } as import('../src/interfaces').ApiMove);
  assert.equal(ctrl.lastPly(), 3);
  assert.equal(ctrl.data.moveRevision, 5);
  assert.equal(recover.mock.callCount(), 0);
});

test('a move during notebook opening supersedes pending activation changes before the board is shown', async t => {
  const { ctrl, send } = await confirmation(t);
  const refresh = t.mock.fn(async () => {
    assert.equal(ctrl.analysisActive, false);
  });
  const queue = t.mock.fn(async () => {});
  ctrl.gameAnalysis = {
    refresh,
    syncForecasts: queue,
    follows: () => false,
  } as unknown as typeof ctrl.gameAnalysis;
  const opening = ctrl.toggleGameAnalysis();
  ctrl.syncForecasts(12);
  ctrl.apiMove({
    ply: 3,
    moveRevision: 8,
    uci: 'h3e3',
    san: 'C2=5',
    fen: XIANGQI_START_FEN,
    dests: '',
  } as import('../src/interfaces').ApiMove);
  ctrl.syncForecasts(13);
  await opening;
  assert.equal(ctrl.analysisActive, true);
  assert.equal(refresh.mock.callCount(), 2);
  assert.equal(queue.mock.callCount(), 0);
  assert.equal(send.mock.callCount(), 0);
});

test('a move in another session clears an old confirmation before the opponent replies', async t => {
  const { ctrl, send } = await confirmation(t);
  const cancel = t.mock.fn();
  ctrl.voiceMove = { cancelResponse: cancel, update() {} } as unknown as typeof ctrl.voiceMove;
  ctrl.sendMove('h1', 'g3', { premove: false });
  const choice = ctrl.question();
  assert.ok(choice && choice.yes);
  const receive = (ply: number, uci: string, san: string) =>
    ctrl.apiMove({
      ply,
      moveRevision: ply + 5,
      uci,
      san,
      fen: XIANGQI_START_FEN,
      dests: '',
    } as import('../src/interfaces').ApiMove);
  receive(3, 'h3e3', 'C2=5');
  assert.deepEqual(cancel.mock.calls[0].arguments, ['submitMove']);
  assert.equal(ctrl.toSubmit, undefined);
  receive(4, 'c7c6', 'p3+1');
  choice.yes.action();
  assert.equal(send.mock.callCount(), 0);
  ctrl.sendMove('h1', 'g3', { premove: false });
  choice.yes.action();
  assert.equal(send.mock.callCount(), 0);
  ctrl.submitMove(true);
  assert.equal(send.mock.callCount(), 1);
  assert.equal(send.mock.calls[0].arguments[1].revision, 9);
});

test('a confirmation keeps its original revision even when the same player can move again', async t => {
  const { ctrl, send } = await confirmation(t);
  ctrl.sendMove('h1', 'g3', { premove: false });
  const draft = ctrl.toSubmit;
  assert.equal(draft?.revision, 7);
  ctrl.data.moveRevision = 9;
  ctrl.submitMove(true);
  assert.equal(ctrl.toSubmit, undefined);
  assert.equal(send.mock.callCount(), 0);
  assert.equal(draft.revision, 7);
});

test('End at the current ply restores the recorded board when a move is awaiting confirmation', async t => {
  const { ctrl, send, displays } = await confirmation(t);
  ctrl.onBoardMove({ from: 'h3', to: 'e3', premove: false, controlKey: false });
  assert.ok(ctrl.toSubmit);
  ctrl.userJump(ctrl.lastPly());
  assert.equal(displays(), 1);
  assert.equal(ctrl.toSubmit, undefined);
  ctrl.submitMove(true);
  assert.equal(send.mock.callCount(), 0);
  ctrl.userJump(ctrl.lastPly());
  assert.equal(displays(), 1);
});

test('a cancelled preview cannot mask the same move by another player session', async t => {
  const { ctrl, send } = await confirmation(t);
  const display = t.mock.method(ctrl.board, 'display');
  ctrl.onBoardMove({ from: 'h3', to: 'e3', premove: false, controlKey: false });
  ctrl.submitMove(false);
  ctrl.apiMove({
    ply: 3,
    moveRevision: 8,
    uci: 'h3e3',
    san: 'C2=5',
    fen: XIANGQI_START_FEN,
    dests: '',
  } as import('../src/interfaces').ApiMove);
  assert.equal(send.mock.callCount(), 0);
  assert.equal(display.mock.calls.at(-1)?.arguments[1]?.kind, 'forward');
});

test('jumping from chat discards the pending move even at the current ply', async t => {
  const { ctrl, send, displays } = await confirmation(t);
  for (const target of [2, 1]) {
    ctrl.sendMove('b2', 'e2', { premove: false });
    assert.equal(ctrl.toSubmit?.u, 'b2e2');
    pubsub.emit('jump', String(target));
    assert.equal(ctrl.ply, target);
    assert.equal(displays(), 3 - target);
    const pending = ctrl.toSubmit;
    ctrl.submitMove(true);
    assert.equal(send.mock.callCount(), 0);
    assert.equal(pending, undefined);
  }
});
