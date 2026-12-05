import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, h, init } from 'snabbdom';

import { actionColor, isPlayerTurn, statusOf } from 'lib/game';

import { CorresClockController } from '../src/corresClock/corresClockCtrl';
import type RoundController from '../src/ctrl';
import { janggiFormationHint } from '../src/view/janggiFormationHint';

function round(): RoundController {
  return {
    data: {
      game: { player: 'white', status: statusOf('started') },
      player: { color: 'white' },
      janggiSetup: 'black',
    },
    board: { element: document.createElement('div') },
    redraw() {},
  } as unknown as RoundController;
}

test('waiting participants get a temporary board hint until the formation changes', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ctrl = round();
  const surface = document.createElement('cg-board');
  const piece = document.createElement('piece');
  surface.append(piece);
  ctrl.board.element.append(surface);
  const press = (target: Element, button = 0) =>
    target.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, button }));
  const patch = init([attributesModule]);
  const view = () =>
    h(
      'div',
      [janggiFormationHint(ctrl)].filter(node => node !== undefined),
    );
  let vnode = patch(document.createElement('div'), view());
  const notice = (vnode.elm as HTMLElement).querySelector('[role=status]')!;
  press(ctrl.board.element);
  press(piece, 2);
  assert.equal(notice.textContent, '');
  press(piece);
  assert.equal(notice.textContent, String(i18n.site.janggiWaiting));
  t.mock.timers.tick(2500);
  vnode = patch(vnode, view());
  press(piece);
  t.mock.timers.tick(2500);
  assert.equal(notice.textContent, String(i18n.site.janggiWaiting));
  t.mock.timers.tick(1000);
  assert.equal(notice.textContent, '');

  ctrl.data.janggiSetup = 'white';
  vnode = patch(vnode, view());
  assert.equal((vnode.elm as HTMLElement).querySelector('[role=status]'), null);
  press(piece);
  assert.equal(notice.textContent, '');
  assert.equal(janggiFormationHint(ctrl), undefined);
  ctrl.data.player.color = 'black';
  assert.ok(janggiFormationHint(ctrl));
  ctrl.data.player.spectator = true;
  assert.equal(janggiFormationHint(ctrl), undefined);
  ctrl.data.player.spectator = false;
  ctrl.data.game.status = statusOf('aborted');
  assert.equal(janggiFormationHint(ctrl), undefined);
  ctrl.data.game.status = statusOf('started');
  ctrl.data.janggiSetup = undefined;
  assert.equal(janggiFormationHint(ctrl), undefined);
});

test('correspondence charges the formation chooser before the first board turn', t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const ctrl = round();
  const clock = (ctrl.corresClock = new CorresClockController(
    ctrl,
    { white: 200, black: 100, increment: 86400, daysPerTurn: 1, showBar: true },
    () => assert.fail('Unexpected flag'),
  ));
  const tick = () => {
    now += 1000;
    t.mock.timers.tick(1000);
  };
  assert.equal(isPlayerTurn(ctrl.data), false);
  tick();
  assert.equal(clock.millisOf('black'), 99000);
  assert.equal(clock.millisOf('white'), 200000);
  ctrl.data.janggiSetup = 'white';
  assert.equal(isPlayerTurn(ctrl.data), true);
  tick();
  assert.equal(clock.millisOf('white'), 199000);
  assert.equal(clock.millisOf('black'), 99000);
  ctrl.data.janggiSetup = undefined;
  assert.equal(actionColor(ctrl.data), 'white');
  ctrl.data.game.player = 'black';
  assert.equal(actionColor(ctrl.data), 'black');
});
