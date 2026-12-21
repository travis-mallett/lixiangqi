import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import type RoundController from '../src/ctrl';
import type { RoundData } from '../src/interfaces';
import MoveOn from '../src/moveOn';

mock.module('lib/permalog', { namedExports: { log() {} } });
const dialog = mock.fn();
mock.module('lib/view', { namedExports: { ...(await import('lib/view')), domDialog: dialog } });
const { make } = await import('../src/socket');
const cash = await import('../../../public/javascripts/vendor/cash.min.js');
Object.assign(globalThis, { $: cash.default });

function fixture(autoSwitch = true, host = true) {
  document.body.innerHTML = `<div class="round__now-playing"><span class="simul">
    <span class="win">0 W</span><span class="draw">0 D</span><span class="loss">0 L</span><span class="ongoing">3</span>
    </span><div class="now-playing"><a href="/board001/white">first</a><a href="/board002seat">second</a>
    <a href="/board003">third</a><a href="/board002extra">unrelated</a></div></div>`;
  const location = { href: '' };
  Object.assign(globalThis, { location });
  Object.assign(site, { sound: { play: mock.fn() } });
  const ctrl = {
    opts: { userId: host ? 'host' : 'visitor' },
    data: {
      simul: { id: 'simul001', hostId: 'host', nbPlaying: 3 },
      game: { id: 'board001', player: 'black', status: { id: 20, name: 'started' } },
      player: { color: 'white' },
      opponent: {},
    } as RoundData,
    moveOn: { get: () => autoSwitch },
    setRedirecting: mock.fn(),
  };
  return { socket: make(() => {}, ctrl as unknown as RoundController), location, ctrl };
}
const score = { id: 'simul001', gameId: 'board002', wins: 1, draws: 0, losses: 0, ongoing: 2 };

for (const autoSwitch of [true, false]) {
  test(`non-current finish updates score and removes only its board, auto-switch ${autoSwitch}`, () => {
    const { socket, location } = fixture(autoSwitch);
    assert.equal(socket.receive('simulScore', score), true);
    assert.equal(document.querySelector('.win')?.textContent, '1 W');
    assert.equal(document.querySelector('.ongoing')?.textContent, '2');
    assert.equal(document.querySelector('a[href="/board002seat"]'), null);
    assert.ok(document.querySelector('a[href="/board002extra"]'));
    assert.ok(document.querySelector('a[href="/board001/white"]'));
    socket.receive('simulPlayerMove', 'board002');
    assert.equal(location.href, '');
    socket.receive('simulPlayerMove', 'board003');
    assert.equal(location.href, autoSwitch ? '/board003' : '');
  });
}

test('score for another simul and score sent to a participant do not mutate the host panel', () => {
  for (const host of [true, false]) {
    const { socket } = fixture(true, host);
    socket.receive('simulScore', host ? { ...score, id: 'other001' } : score);
    assert.ok(document.querySelector('a[href="/board002seat"]'));
    assert.equal(document.querySelector('.ongoing')?.textContent, '3');
  }
});

test('final score blocks every late auto-switch and duplicate score is harmless', () => {
  const { socket, location } = fixture();
  socket.receive('simulScore', { ...score, ongoing: 0 });
  socket.receive('simulScore', { ...score, ongoing: 0 });
  socket.receive('simulPlayerMove', 'board003');
  assert.equal(location.href, '');
  assert.equal(document.querySelector('.ongoing')?.textContent, '0');
});

test('auto-switch respects host turn and the currently displayed board', () => {
  const { socket, location, ctrl } = fixture();
  socket.receive('simulPlayerMove', 'board001');
  ctrl.data.game.player = 'white';
  socket.receive('simulPlayerMove', 'board003');
  assert.equal(location.href, '');
});

test('existing simulEnd dialog remains the completion path and blocks late switches', () => {
  const { socket, location } = fixture();
  dialog.mock.resetCalls();
  socket.receive('simulEnd', { id: 'simul001', name: 'Standard fixture' });
  assert.equal(dialog.mock.callCount(), 1);
  socket.receive('simulPlayerMove', 'board003');
  assert.equal(location.href, '');
});

for (const event of ['simulScore', 'simulEnd']) {
  test(`${event} also stops the existing move-on controller after final completion`, () => {
    const { socket, ctrl } = fixture();
    socket.receive(event, { ...score, ongoing: 0, name: 'Standard fixture' });
    assert.equal(ctrl.data.simul?.nbPlaying, 0);
    const moveOn = new MoveOn(ctrl as unknown as RoundController, `simul-finish-${event}`);
    moveOn.get = () => true;
    moveOn.next();
    assert.equal(ctrl.setRedirecting.mock.callCount(), 0);
  });
}
