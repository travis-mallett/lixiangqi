import assert from 'node:assert/strict';
import { test } from 'node:test';
import { h, init } from 'snabbdom';

import { myPage, renderPager, type PaginatedCtrl } from '../src/view/pagination';

test('scroll to my standing always returns to my page and resumes following', () => {
  for (const focused of [true, false]) {
    const ctrl = {
      data: { me: { rank: 21 }, id: 'standing', nbPlayers: 45 },
      page: 1,
      pages: {},
      focusOnMe: focused,
      redraw() {},
      scrollToMe() {
        ctrl.page = myPage(ctrl)!;
      },
    } as PaginatedCtrl<unknown>;
    const patch = init([]);
    const vnode = patch(document.createElement('div'), h('section', renderPager(ctrl, h('i'), h('input'))));
    const target = (vnode.elm as HTMLElement).querySelector<HTMLButtonElement>('button.fbt:not(.is)')!;
    target.click();
    assert.equal(ctrl.page, 3);
    assert.equal(ctrl.focusOnMe, true);
    // A withdrawal can arrive between the render and the event.
    ctrl.data.me = undefined;
    ctrl.focusOnMe = false;
    target.click();
    assert.equal(ctrl.focusOnMe, false);
    assert.equal(ctrl.page, 3);
  }
});
