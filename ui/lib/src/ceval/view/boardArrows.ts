import { coordinateMove, type BoardMark } from '@lixiangqi/board';

import { armyOfSeat } from '../../game/banqi';
import {
  engineArrowMoves,
  moveArrowShape,
  recommendedArrowShapes,
  variationArrowShapes,
} from './recommendedArrows';

/**
 * Every arrow an analysis board draws from engine and navigation state. The
 * analysis page, studies and relays all render through this module, so the
 * vocabulary cannot drift between them.
 */
export interface AnalysisBoardArrowState {
  /** Engine MultiPV lines, most preferred first. */
  readonly engineLines: readonly (readonly string[])[];
  /** Includes the seat to move and, in Banqi, its army assignment. */
  readonly fen: string;
  /** Board perspective. */
  readonly orientation: 'red' | 'black';
  /** Continuations of the current position, in display order. */
  readonly children?: readonly string[];
  /** Move currently previewed by an explorer or engine hover. */
  readonly previewMove?: string;
  /** Threat-mode replies. */
  readonly threatMoves?: readonly string[];
}

/** Support arrows keep the lichess colour meanings in the shared arrow style. */
const PREVIEW_COLOR = '#003088';
const VARIATION_COLOR = '#ff7a00';
const THREAT_COLOR = '#882020';
const SUPPORT_OPACITY = 0.6;
/** A lone continuation is the main line; only alternatives earn variation arrows. */
const MIN_VARIATION_ARROWS = 2;
const MAX_VARIATION_ARROWS = 5;
const MOVE_PATTERN = /^[a-i](?:10|[1-9])[a-i](?:10|[1-9])$/;

export function analysisBoardArrows(state: AnalysisBoardArrowState): BoardMark[] {
  // Keep branch numbering in move-list order even when an engine line covers a move.
  const engineMoves = new Set(engineArrowMoves(state.engineLines));
  const allChildren = dedupe(state.children ?? []);
  const arrows: BoardMark[] = [];
  const badges: BoardMark[] = [];
  if (allChildren.length >= MIN_VARIATION_ARROWS) {
    allChildren.slice(0, MAX_VARIATION_ARROWS).forEach((move, index) => {
      if (engineMoves.has(move) || !MOVE_PATTERN.test(move)) return;
      const [from, to] = coordinateMove(move);
      const { arrow, badge } = variationArrowShapes(from, to, state.orientation, VARIATION_COLOR, index + 1);
      arrows.push(arrow);
      badges.push(badge);
    });
  }
  arrows.push(...supportArrows(state.threatMoves, THREAT_COLOR, state.orientation));
  const [, active, variant, firstArmy] = state.fen.split(' ');
  const seat = active === 'b' ? 'black' : 'red';
  const turn = variant === 'banqi' ? (firstArmy === '-' ? 'unassigned' : armyOfSeat(state.fen, seat)) : seat;
  arrows.push(...recommendedArrowShapes(state.engineLines, turn, state.orientation));
  if (state.previewMove) arrows.push(...supportArrows([state.previewMove], PREVIEW_COLOR, state.orientation));
  return arrows.concat(badges);
}

function supportArrows(
  moves: readonly string[] | undefined,
  color: string,
  orientation: 'red' | 'black',
): BoardMark[] {
  return (moves ?? []).flatMap(move => {
    if (!MOVE_PATTERN.test(move)) return [];
    const [from, to] = coordinateMove(move);
    return [moveArrowShape(from, to, orientation, { color, opacity: SUPPORT_OPACITY })];
  });
}

function dedupe(moves: readonly string[]): string[] {
  return [...new Set(moves)];
}
