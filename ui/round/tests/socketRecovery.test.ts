import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import type RoundController from '../src/ctrl';
import type { RoundData, RoundOpts } from '../src/interfaces';

const snapshot = { player: { version: 8, color: 'black' }, game: { turns: 1, player: 'black' } } as RoundData;
const read = mock.fn(async () => snapshot);
const install = mock.fn();
const wsAcceptSnapshot = mock.fn((_version: number) => true);
const wsConnect = mock.fn((_url: string, _version: number, _settings: { onReconnect(): void }) => ({
  send() {},
}));
mock.module('lib/permalog', { namedExports: { log() {} } });
mock.module('lib/socket', {
  namedExports: { ...(await import('lib/socket')), wsConnect, wsAcceptSnapshot },
});

mock.module('../src/xhr', { namedExports: { ...(await import('../src/xhr')), reload: read } });
const { make } = await import('../src/socket');
mock.module('../src/ctrl', {
  defaultExport: class {
    readonly socket = make(() => {}, this as unknown as RoundController);
    readonly reload = install;
    moveOn = { get: () => false, toggle() {} };
  },
});
mock.module('../src/view/room', {
  namedExports: { mountRoom: () => ({ destroy() {}, redraw() {} }), roomView() {}, tableView() {} },
});
mock.module('../src/view/playGuide', {
  namedExports: {
    renderPlayGuide() {},
    renderPlayGuideMobileButton() {},
    mountPlayGuideSideCard: () => ({ redraw() {}, destroy() {} }),
  },
});

test('player and spectator recover their round snapshot in place when HTTP lags behind socket recovery', async t => {
  document.documentElement.lang = 'en';
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, location: window.location });
  const { initModule } = await import('../src/round');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const navigate = mock.fn();
  Object.assign(site, { reload: navigate });
  for (const spectator of [false, true]) {
    const opts = {
      data: {
        game: { id: 'round001' },
        player: { color: 'black', id: 'seat', version: 7, spectator },
      },
    } as RoundOpts;
    read.mock.resetCalls();
    install.mock.resetCalls();
    await initModule(opts);
    const [url, version, settings] = wsConnect.mock.calls.at(-1)!.arguments;
    assert.equal(url, spectator ? '/watch/round001/black/v6' : '/play/round001seat/v6');
    assert.equal(version, 7);
    assert.equal(read.mock.callCount(), 0);
    read.mock.mockImplementationOnce(async () => {
      throw Error('temporarily unavailable');
    });
    settings.onReconnect();
    assert.equal(read.mock.callCount(), 1);
    await assert.rejects(read.mock.calls[0].result!);
    assert.equal(navigate.mock.callCount(), 0);
    t.mock.timers.tick(999);
    assert.equal(read.mock.callCount(), 1);
    t.mock.timers.tick(1);
    assert.equal(read.mock.callCount(), 2);
    await read.mock.calls[1].result;
    assert.deepEqual(install.mock.calls[0].arguments, [snapshot, true]);
  }
});

test('a lower cursor offers one native reload for a pending move and recognizes a finished or advanced game', async () => {
  const board = { fen: 'starting position', ply: 0 };
  const data = {
    ...snapshot,
    steps: [board],
    game: { ...snapshot.game, status: { id: 20, name: 'started' } },
  } as RoundData;
  const ctrl = { data, toSubmit: { u: 'a1a2' }, reload: mock.fn() };
  const nativeReload = mock.fn();
  const siteReload = mock.fn();
  Object.assign(globalThis, { location: { reload: nativeReload } });
  Object.assign(site, { reload: siteReload });
  wsAcceptSnapshot.mock.mockImplementation(() => false);
  const socket = make(() => {}, ctrl as unknown as RoundController);
  async function receiveSnapshot(result: RoundData) {
    read.mock.resetCalls();
    read.mock.mockImplementation(() => Promise.resolve(result));
    socket.recover();
    await read.mock.calls[0].result;
    await read.mock.calls[1].result;
    await Promise.resolve();
    assert.equal(read.mock.callCount(), 2);
  }
  try {
    await receiveSnapshot(data);
    await receiveSnapshot(data);
    assert.equal(nativeReload.mock.callCount(), 1);
    assert.equal(ctrl.reload.mock.callCount(), 0);
    assert.equal(siteReload.mock.callCount(), 0);
    const advanced = { ...data, steps: [board, { fen: 'next position', ply: 1 }] } as RoundData;
    await receiveSnapshot(advanced);
    assert.deepEqual(ctrl.reload.mock.calls[0].arguments, [advanced, true]);
    const ended = { ...data, game: { ...data.game, status: { id: 31, name: 'resign' } } } as RoundData;
    await receiveSnapshot(ended);
    assert.deepEqual(ctrl.reload.mock.calls[1].arguments, [ended, true]);
    assert.equal(siteReload.mock.callCount(), 2);
  } finally {
    wsAcceptSnapshot.mock.mockImplementation(() => true);
    read.mock.mockImplementation(async () => snapshot);
  }
});
