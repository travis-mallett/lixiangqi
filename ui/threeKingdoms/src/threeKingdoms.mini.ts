import type { BoardView } from '@lixiangqi/board';

import { createXiangqiBoard, websiteBoardPresentation } from 'lib/board';
import * as domData from 'lib/data';
import { pubsub } from 'lib/pubsub';

import { position } from './board';
import { loadRules } from './runtime';

let initialized = false;
const boards = new Map<HTMLElement, { view: BoardView; encoded: string }>();

export function initModule(): void {
  if (initialized) return;
  initialized = true;
  const render = async (root: HTMLElement = document.body) => {
    for (const [element, board] of boards) if (!element.isConnected) board.view.destroy();
    const elements = [...root.querySelectorAll<HTMLElement>('[data-three-kingdoms-position]')].filter(
      e => boards.get(e)?.encoded !== e.dataset.threeKingdomsPosition,
    );
    if (!elements.length) return;
    const rules = await loadRules();
    for (const element of elements) {
      if (!element.isConnected) continue;
      const encoded = element.dataset.threeKingdomsPosition!;
      const previous = boards.get(element);
      if (previous?.encoded === encoded) continue;
      const state = position(rules.inspect(encoded || rules.initial()));
      if (previous) {
        previous.view.display(state, { kind: 'jump' });
        previous.encoded = encoded;
        continue;
      }
      const board = createXiangqiBoard(element, state, websiteBoardPresentation({}, 'thumbnail', 'red'));
      boards.set(element, { view: board, encoded });
      domData.set(element, 'board', board);
      board.onDestroy(() => {
        boards.delete(element);
        domData.set(element, 'board', undefined);
      });
    }
  };
  pubsub.on('content-loaded', render);
  void render();
}
