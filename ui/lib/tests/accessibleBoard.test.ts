import type { BoardView } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, init } from 'snabbdom';

import { accessibleBoard } from '../src/nvui/board';

for (const boardStyle of ['table', 'plain'] as const)
  for (const side of ['red', 'black'])
    test(`RTL ${boardStyle} keyboard navigation follows ${side} perspective without navigating history`, () => {
      const board = {
        getDefinition: () => ({ geometry: { columns: 9, rows: 10 }, participants: ['red', 'black'] }),
        position: () => ({ pieces: new Map() }),
        selectedLocation: () => undefined,
      } as unknown as BoardView;
      const parent = document.createElement('div');
      parent.dir = 'rtl';
      document.body.append(parent);
      try {
        let history = 0;
        parent.addEventListener('keydown', () => history++);
        init([attributesModule])(
          parent.appendChild(document.createElement('div')),
          accessibleBoard(board, () => {}, side, { boardStyle }),
        );
        const square = (key: string) => parent.querySelector<HTMLButtonElement>(`[data-location="${key}"]`)!;
        const start = square('h10');
        start.focus();
        start.dispatchEvent(
          new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }),
        );
        assert.equal(history, 0);
        assert.equal(document.activeElement, square(side === 'red' ? 'g10' : 'i10'));
        assert.equal(parent.querySelector('.board-wrapper')!.getAttribute('dir'), 'ltr');
        assert.equal(start.getAttribute('dir'), 'auto');
        assert.match(start.getAttribute('aria-label')!, /^h10: /);
      } finally {
        parent.remove();
      }
    });
