import assert from 'node:assert/strict';
import { test } from 'node:test';

import { XIANGQI_START_FEN } from 'lib/game/xiangqi';
import { pubsub } from 'lib/pubsub';

import type { RoundData } from '../src/interfaces';

test('jumping from chat discards the pending move even at the current ply', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Object.assign(globalThis, {
    location: window.location,
    $: () => ({ toggleClass() {}, hasClass: () => false }),
  });
  t.mock.module('voice', { namedExports: { makeVoiceMove() {} } });
  t.mock.module('lib/permalog', { namedExports: { log() {} } });
  Object.assign(site, { powertip: {}, sound: { play() {}, speech: () => false } });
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
    pref: { submitMove: true },
    steps: [1, 2].map(ply => ({ ply, fen: XIANGQI_START_FEN })),
  } as unknown as RoundData;
  const send = t.mock.fn();
  let displays = 0;
  const ctrl = new Controller({ data, socketSend: send, noab: true, onChange() {} }, () => {});
  ctrl.board = {
    element: document.createElement('div'),
    cancelInput() {},
    display() {
      displays++;
    },
    setInteraction() {},
  } as unknown as typeof ctrl.board;

  for (const target of [2, 1]) {
    ctrl.sendMove('b2', 'e2', { premove: false });
    assert.equal(ctrl.toSubmit?.u, 'b2e2');
    pubsub.emit('jump', String(target));
    assert.equal(ctrl.ply, target);
    assert.equal(displays, 1);
    displays = 0;
    const pending = ctrl.toSubmit;
    ctrl.submitMove(true);
    assert.equal(send.mock.callCount(), 0);
    assert.equal(pending, undefined);
  }
});
