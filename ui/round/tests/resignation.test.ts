import assert from 'node:assert/strict';
import { test } from 'node:test';

import { abortable, resignable } from 'lib/game';
import { XIANGQI_START_FEN } from 'lib/game/xiangqi';

import type { RoundData, RoundOpts } from '../src/interfaces';

test('ranked openings allow abort through the first reply, including Banqi flips', () => {
  for (const key of ['banqi', 'standard']) {
    for (const turns of [0, 1, 2]) {
      const data = {
        game: { ranked: true, variant: { key }, status: { id: 20 }, turns },
      } as unknown as RoundData;
      assert.equal(abortable(data), turns < 2);
      assert.equal(resignable(data), turns >= 2);
    }
  }
});

test('confirmed resignation presents the server result once, even when a reload delivers it first', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Object.assign(globalThis, {
    location: window.location,
    $: () => ({ toggleClass() {}, hasClass: () => false }),
  });
  const play = t.mock.fn();
  t.mock.module('voice', { namedExports: { makeVoiceMove() {} } });
  t.mock.module('lib/permalog', { namedExports: { log() {} } });
  const snapshot = Promise.withResolvers<RoundData>();
  const read = t.mock.fn(() => snapshot.promise);
  t.mock.module('../src/xhr', { namedExports: { reload: read, whatsNext() {} } });
  Object.assign(site, { powertip: {}, sound: { play, say() {} } });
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
    pref: { confirmResign: true },
    correspondence: { white: 600, black: 600, increment: 600 },
    steps: [{ ply: 2, fen: XIANGQI_START_FEN }],
  } as unknown as RoundData;
  const send = t.mock.fn();
  const onEnd = t.mock.fn();
  const ctrl = new Controller(
    { data, socketSend: send, noab: true, onEnd } as unknown as RoundOpts,
    () => {},
  );
  ctrl.board = {
    element: document.createElement('div'),
    cancelInput() {},
    display() {},
    setInteraction() {},
  } as typeof ctrl.board;
  const loading = t.mock.method(ctrl, 'setLoading');
  ctrl.resign(true);
  assert.equal(send.mock.callCount(), 0);
  ctrl.resign(true);
  assert.deepEqual(
    send.mock.calls.map(call => call.arguments),
    [['resign']],
  );
  assert.equal(ctrl.resignConfirm, undefined);
  assert.equal(ctrl.loading, true);
  const finished = structuredClone(data);
  finished.game.status = { id: 31, name: 'resign' };
  finished.game.winner = 'black';
  delete finished.correspondence;
  const onTimeout = loading.mock.calls[0].arguments[2];
  assert.ok(onTimeout);
  onTimeout();
  assert.equal(read.mock.callCount(), 1);
  snapshot.resolve(finished);
  await snapshot.promise;
  assert.equal(ctrl.loading, false);
  assert.equal(ctrl.corresClock, undefined);
  ctrl.socket.receive('endData', { status: finished.game.status, winner: 'black' });
  assert.deepEqual(
    play.mock.calls.map(call => call.arguments),
    [['defeat']],
  );
  assert.equal(onEnd.mock.callCount(), 1);
});
