import type { RulesState } from 'xiangqi';

import type { EngineAnalysis, PikafishHistory } from 'lib/ceval/engines/pikafishProtocol';
import { replayXiangqiVariation } from 'lib/game/xiangqiNotation';

import {
  adjudicateAlternative,
  hasUsableScore,
  playerScore,
  winningContinuation,
  type PuzzleDecision,
  type PuzzleObjective,
  type WinningContinuation,
} from './xiangqiAdjudication';
import type XiangqiPuzzleEngine from './xiangqiPuzzleEngine';

export interface AlternativeResult {
  evaluation: EngineAnalysis;
  continuation?: WinningContinuation;
  decision: PuzzleDecision;
  // Only a proved escape can justify ending a bounded search early with a loss.
  exhausted: boolean;
}

export async function evaluateAlternative(
  engine: XiangqiPuzzleEngine,
  objective: PuzzleObjective,
  state: RulesState,
  playerMoves: number,
  history: PikafishHistory,
  current: () => boolean,
  onProgress?: (analysis: EngineAnalysis) => void,
  startedAt?: number,
): Promise<AlternativeResult | undefined> {
  const remaining = objective.allowance - playerMoves;
  const probe =
    objective.mate &&
    state.turn !== objective.player &&
    history.ruleset === 'unrestricted-v1' &&
    remaining >= 0
      ? { remaining, legalMoves: state.legalMoves, startedAt }
      : undefined;
  const evaluation = await engine.evaluate(state.fen, history, onProgress, probe);
  if (!current()) return;
  const decide = async (): Promise<AlternativeResult> => {
    if (!hasUsableScore(evaluation, probe?.remaining))
      throw new Error('Pikafish returned no usable puzzle score');
    const pv = evaluation.lines[0]?.pvMoves ?? [];
    if (
      evaluation.score.noMate !== undefined &&
      (pv.length !== 1 || pv[0] !== evaluation.bestMove || !state.legalMoves.includes(pv[0]))
    )
      throw new Error('Pikafish returned no legal escaping defense');
    const mate = playerScore(evaluation.score, objective.player).mate;
    const continuation =
      objective.mate && mate !== undefined && mate > 0 && mate <= remaining
        ? await winningContinuation(objective, state, evaluation, playerMoves, history)
        : undefined;
    const variationStates =
      objective.mate || !pv.length
        ? undefined
        : (await replayXiangqiVariation(history.initialFen, history.moves, history.ruleset!, pv)).moves.map(
            move => move.state,
          );
    const decision = adjudicateAlternative(
      objective,
      state,
      evaluation,
      playerMoves,
      continuation,
      variationStates,
    );
    return {
      evaluation,
      continuation,
      decision,
      exhausted: !!probe?.remaining && decision.result === 'fail' && evaluation.score.noMate === undefined,
    };
  };
  const result = await decide();
  return current() ? result : undefined;
}
