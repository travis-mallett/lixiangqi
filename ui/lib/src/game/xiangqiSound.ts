import type { BoardView, BoardEffect } from '@lixiangqi/board';

import { isXiangqiCapture } from '../game';
import { nodeAtPath, parentPath, type RulesState, type XiangqiMoveTree } from '../tree/native';
import { isBanqiBoardWin, isXiangqiMate, traditionalJungleWin } from './adjudication';

export interface XiangqiMoveSound {
  capture: boolean;
  check: boolean;
  mate: boolean;
}

export function xiangqiMoveSound(state?: RulesState): XiangqiMoveSound {
  return {
    capture: state?.capture === true,
    check: state?.check === true,
    mate: state?.termination
      ? isXiangqiMate(undefined, state.termination) || isBanqiBoardWin(state.variant, state.termination)
      : state?.checkmate === true ||
        (state?.immediateEnd?.ended === true &&
          state.legalMoves.length === 0 &&
          ['1-0', '0-1'].includes(state.gameResult)),
  };
}

export function xiangqiTransitionSound(
  tree: XiangqiMoveTree,
  fromPath: string,
  toPath: string,
): XiangqiMoveSound | undefined {
  if (parentPath(toPath) !== fromPath || !tree.pathExists(fromPath)) return undefined;
  const origin = nodeAtPath(tree, fromPath);
  const destination = nodeAtPath(tree, toPath);
  if (!origin || !destination || destination === tree.root) return undefined;
  return xiangqiMoveSound({
    ...destination.state,
    capture: destination.state.capture ?? isXiangqiCapture(origin.state.fen, destination.state.fen),
  });
}

export function xiangqiMoveEffects(state: RulesState, boardTheme?: string): BoardEffect[] {
  return traditionalJungleWin(boardTheme, state.termination)
    ? ['checkmate']
    : moveEffects(xiangqiMoveSound(state));
}

export function playXiangqiMoveSound(board: BoardView, state: RulesState): void {
  board.presentTransition({
    kind: 'forward',
    effects: xiangqiMoveEffects(state, board.element.dataset.board),
  });
}

export function playXiangqiTransitionSound(
  board: BoardView,
  tree: XiangqiMoveTree,
  fromPath: string,
  toPath: string,
  confirmationId?: string,
): void {
  const sound = xiangqiTransitionSound(tree, fromPath, toPath);
  if (sound) {
    const win = traditionalJungleWin(
      board.element.dataset.board,
      nodeAtPath(tree, toPath)?.state.termination,
    );
    board.presentTransition({
      ...(confirmationId ? { kind: 'confirmation', id: confirmationId } : { kind: 'forward' }),
      effects: win ? ['checkmate'] : moveEffects(sound),
    });
  }
}

function moveEffects(sound: XiangqiMoveSound): BoardEffect[] {
  const effects: BoardEffect[] = [];
  if (sound.capture) effects.push('capture');
  if (sound.check) effects.push('check');
  if (sound.mate) effects.push('checkmate');
  return effects;
}
