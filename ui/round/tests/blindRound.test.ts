import assert from 'node:assert/strict';
import { test } from 'node:test';

import { XIANGQI_START_FEN } from 'lib/game/xiangqi';

import type { RoundData } from '../src/interfaces';

test('blind round owns one board before and after the asynchronous view loads', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Object.assign(globalThis, {
    location: window.location,
    $: () => ({ toggleClass() {}, hasClass: () => false }),
  });
  t.mock.module('voice', { namedExports: { makeVoiceMove() {} } });
  t.mock.module('lib/permalog', { namedExports: { log() {} } });
  const board = { position: () => ({ active: 'red' }), onDestroy() {}, redraw() {}, destroy() {} };
  const create = t.mock.fn(() => board);
  t.mock.module('lib/board', {
    namedExports: {
      createXiangqiBoard: create,
      websiteBoardPresentation: () => ({}),
      xiangqiPosition: () => ({}),
      makeBoardResizable: () => {},
    },
  });
  const nvui = { render() {} };
  Object.assign(site, {
    blindMode: true,
    powertip: {},
    sound: { play() {}, saySan() {}, speech: () => false },
    asset: { ...site.asset, loadEsm: async () => nvui },
  });
  const { default: Controller } = await import('../src/ctrl');
  const { render } = await import('../src/board');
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
    pref: {},
    steps: [1, 2].map(ply => ({ ply, fen: XIANGQI_START_FEN })),
  } as unknown as RoundData;
  const redraw = t.mock.fn();
  const ctrl = new Controller({ data, socketSend() {}, noab: true, onChange() {} }, redraw);
  assert.equal(ctrl.board, board);
  assert.equal(render(ctrl), undefined);
  t.mock.timers.tick(200);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(ctrl.nvui, nvui);
  assert.equal(ctrl.board, board);
  assert.equal(create.mock.callCount(), 1);
});
