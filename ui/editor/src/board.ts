import { boardPresentation, type BoardView, type VisiblePiece } from '@lixiangqi/board';

import { makeBoardResizable, createXiangqiBoard } from 'lib/board';
import { ShowResizeHandle } from 'lib/prefs';

import type EditorCtrl from './ctrl';

export function makeGround(element: HTMLElement, ctrl: EditorCtrl): BoardView {
  const board = createXiangqiBoard(
    element,
    ctrl.position(),
    {
      ...boardPresentation('editor', ctrl.orientation),
      coordinates: ctrl.cfg.options?.coordinates !== false,
      motion: { duration: ctrl.cfg.animation.duration },
    },
    { mode: 'edit', onChange: () => ctrl.changed() },
  );

  makeBoardResizable(board, ctrl.cfg.embed ? ShowResizeHandle.Never : ShowResizeHandle.Always);
  const placeSelected = (event: PointerEvent): void => {
    if (ctrl.selected === 'pointer') return;
    if (event.button !== 0 || event.shiftKey || !event.isPrimary) return;
    if ((event.target as Element).closest('cg-resize')) return;
    const location = board.locationAt([event.clientX, event.clientY]);
    if (!location) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    board.cancelInput();
    board.place(location, ctrl.selected === 'trash' ? undefined : ctrl.selected);
  };
  element.addEventListener('pointerdown', placeSelected, true);
  board.onDestroy(() => {
    element.removeEventListener('pointerdown', placeSelected, true);
  });
  ctrl.attachGround(board);
  return board;
}

export function dragPiece(board: BoardView, piece: VisiblePiece, event: MouseEvent | TouchEvent): void {
  event.preventDefault();
  board.dragPiece(piece, event);
}
