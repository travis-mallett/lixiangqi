import assert from 'node:assert/strict';
import { test } from 'node:test';

import type RoundController from '../src/ctrl';
import MoveOn from '../src/moveOn';

test('correspondence auto-switch waits two seconds and rechecks the turn and toggle', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const game = { speed: 'correspondence', player: 'black', status: { id: 20 } };
  const ctrl = { data: { game, player: { color: 'white' }, opponent: {} } } as RoundController;
  const moveOn = new MoveOn(ctrl, 'test-move-on');
  moveOn.get = () => true;

  moveOn.next();
  game.player = 'white';
  t.mock.timers.tick(2000);
  assert.equal(request.mock.callCount(), 0);

  game.player = 'black';
  moveOn.next();
  moveOn.get = () => false;
  t.mock.timers.tick(2000);
  assert.equal(request.mock.callCount(), 0);

  moveOn.get = () => true;
  moveOn.next();
  game.status.id = 30;
  moveOn.next();
  t.mock.timers.tick(1999);
  assert.equal(request.mock.callCount(), 0);
  t.mock.timers.tick(1);
  assert.equal(request.mock.callCount(), 1);
});
