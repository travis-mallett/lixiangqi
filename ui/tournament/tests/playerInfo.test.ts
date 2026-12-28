import assert from 'node:assert/strict';
import { test } from 'node:test';
import { init, attributesModule } from 'snabbdom';

import type TournamentController from '../src/ctrl';
document.documentElement.lang = 'en';
const { default: playerInfo } = await import('../src/view/playerInfo');

test('player details use keyboard activation and row clicks for the same pairing', t => {
  const open = t.mock.method(window, 'open', () => null);
  const team = t.mock.fn();
  const tip = site.powertip;
  site.powertip = { ...tip, manualUserIn() {}, manualGameIn() {} };
  t.after(() => {
    site.powertip = tip;
  });
  const ctrl = {
    data: { id: 'winter01', teamBattle: { teams: { river: ['River'], lake: ['Lake'] } } },
    playerInfo: {
      id: 'cannon',
      data: {
        player: { id: 'cannon', name: 'Cannon', team: 'river', nb: { game: 1, win: 1 } },
        pairings: [{ id: 'fixture1', color: 'black', op: { name: 'Horse' }, status: 30, score: 2 }],
      },
    },
    showTeamInfo: team,
    redraw() {},
  } as unknown as TournamentController;
  const patch = init([attributesModule]);
  const vnode = patch(document.createElement('main'), playerInfo(ctrl));
  const root = vnode.elm as HTMLElement;
  const pairing = root.querySelector<HTMLElement>('tr[data-href]')!;
  assert.equal(pairing.tabIndex, 0);
  pairing.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  assert.equal(open.mock.callCount(), 0);
  pairing.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  pairing.querySelector('td')!.click();
  assert.deepEqual(
    open.mock.calls.map(call => call.arguments[0]),
    ['/fixture1/black', '/fixture1/black'],
  );
  root.querySelector<HTMLButtonElement>('button.team')!.click();
  assert.equal(team.mock.calls[0].arguments[0], 'river');
  ctrl.playerInfo.data!.player.team = 'lake';
  patch(vnode, playerInfo(ctrl));
  root.querySelector<HTMLButtonElement>('button.team')!.click();
  assert.equal(team.mock.calls[1].arguments[0], 'lake');
});
