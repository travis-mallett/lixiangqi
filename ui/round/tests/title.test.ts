import assert from 'node:assert/strict';
import { test } from 'node:test';

import type RoundController from '../src/ctrl';

test('the turn indicator restores the favicon declared by the page', async t => {
  const favicon = document.createElement('link');
  favicon.id = 'favicon';
  favicon.rel = 'icon';
  const normal = (favicon.href = 'https://static.example/assets/logo/favicon.png');
  document.head.append(favicon);
  t.after(() => favicon.remove());
  t.mock.method(document, 'hasFocus', () => false);
  t.mock.timers.enable({ apis: ['setTimeout'] });

  const title = await import('../src/title');
  title.init();
  const data = {
    game: { status: { id: 20 }, player: 'white' },
    player: { color: 'white' },
  };
  const ctrl = { data } as RoundController;
  const showTurn = () => {
    title.set(ctrl);
    t.mock.timers.tick(200);
    assert.equal(new URL(favicon.href).pathname, '/assets/logo/favicon-turn.png');
  };
  const assertStopped = () => {
    assert.equal(favicon.href, normal);
    t.mock.timers.tick(1000);
    assert.equal(favicon.href, normal);
  };

  showTurn();
  t.mock.timers.tick(1000);
  assert.equal(favicon.href, normal);
  t.mock.timers.tick(1000);
  window.dispatchEvent(new window.Event('focus'));
  assertStopped();

  showTurn();
  data.game.player = 'black';
  title.set(ctrl);
  assertStopped();

  data.game.player = 'white';
  ctrl.data.janggiSetup = 'black';
  title.set(ctrl);
  assertStopped();
  assert.ok(document.title.startsWith(String(i18n.site.waitingForOpponent)));
  ctrl.data.janggiSetup = 'white';
  showTurn();
  assert.ok(document.title.startsWith(String(i18n.site.janggiFormation)));
  ctrl.data.janggiSetup = undefined;
  title.set(ctrl);
  assert.ok(document.title.startsWith(String(i18n.site.yourTurn)));

  for (const terminalStatus of [25, 30]) {
    data.game.status.id = 20;
    showTurn();
    data.game.status.id = terminalStatus;
    title.set(ctrl);
    assertStopped();
  }
});
