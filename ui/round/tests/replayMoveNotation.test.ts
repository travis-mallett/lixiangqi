import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, classModule, init, type VNode } from 'snabbdom';

import type RoundController from '../src/ctrl';

const patch = init([classModule, attributesModule]);

test('round replay move list preserves leading P on English WXF soldier moves and renders draw offers', async () => {
  const originalMatchMedia = window.matchMedia;
  window.matchMedia = () => ({ matches: false }) as MediaQueryList;
  (globalThis as any).i18n = {
    site: {
      analysis: 'Analysis',
      menu: 'Menu',
    },
  };

  try {
    const { render: renderReplay } = await import('../src/view/replay');
    const ctrl = {
      nvui: false,
      ply: 1,
      menu: () => false,
      isLate: () => false,
      canToggleRecordedClockPlayback: () => false,
      replayEnabledByPref: () => true,
      pendingStep: () => undefined,
      userJump() {},
      redraw() {},
      data: {
        local: true,
        game: {
          id: 'testgame',
          variant: { key: 'standard', name: 'Xiangqi' },
          status: { id: 20, name: 'started' },
          turns: 2,
          startedAtTurn: 0,
          drawOffers: [2],
        },
        player: {
          color: 'white',
          spectator: false,
        },
        opponent: {
          color: 'black',
        },
        steps: [
          { ply: 0, fen: 'start', san: '', uci: '' },
          { ply: 1, fen: 'after1', san: 'P7+1', uci: 'c4c5' },
          { ply: 2, fen: 'after2', san: 'P3+1', uci: 'c7c6' },
        ],
      },
    } as unknown as RoundController;

    const host = document.createElement('div');
    const mountTarget = document.createElement('div');
    host.append(mountTarget);
    const vnode = renderReplay(ctrl) as VNode;
    assert.ok(vnode && typeof vnode === 'object');
    patch(mountTarget, vnode);

    const moveEls = Array.from(host.querySelectorAll('z7yx'));
    assert.equal(moveEls.length, 2);
    assert.equal(moveEls[0].textContent, 'P7+1');
    assert.ok(moveEls[0].classList.contains('a1t'));
    assert.equal(moveEls[1].childNodes[0]?.textContent, 'P3+1');
    assert.equal(moveEls[1].querySelector('draw')?.textContent, '½?');
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

test('a live Jieqi reveal and the reloaded step have the same notation in either language', async () => {
  const { roundMoveNotation, upgradeServerData } = await import('../src/util');
  const move = { san: 'E7+5', sanZh: '相七进五', reveal: 'chariot' };
  for (const style of ['chinese', 'english'] as const) {
    const data = { steps: [{ ...move }], pref: { notationStyle: style } };
    const live = roundMoveNotation(move, style);
    upgradeServerData(data as unknown as RoundController['data']);
    assert.equal(live, style === 'english' ? 'E7+5→R' : '相七进五→R');
    assert.equal(data.steps[0].san, live);
  }
});
