import assert from 'node:assert/strict';
import { test } from 'node:test';

import { horizontalMoveListScrollPosition } from '../src/view/horizontalMoveList';

test('move list centers the active move from either scroll direction without drifting', () => {
  const list = document.createElement('div');
  const move = document.createElement('button');
  Object.defineProperties(list, { clientWidth: { value: 300 }, clientLeft: { value: 2 } });
  list.getBoundingClientRect = () => ({ left: 48 }) as DOMRect;
  for (const direction of [-1, 1]) {
    list.scrollLeft = direction * 200;
    const target = direction * 1200;
    move.getBoundingClientRect = () => {
      const center = 200 + target - list.scrollLeft;
      return { left: center - 25, right: center + 25 } as DOMRect;
    };
    assert.equal(horizontalMoveListScrollPosition(list, move), target);
    list.scrollLeft = target;
    assert.equal(horizontalMoveListScrollPosition(list, move), target);
  }
});
