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
  const bounded =
    objective.mate &&
    state.turn !== objective.player &&
    history.ruleset === 'unrestricted-v1' &&
    remaining >= 0;
  // The move response already supplies the legal root. All deviations need
  // only progress counters until the final, fully replayed line.
  const evaluation = await engine.evaluate(state.fen, history, onProgress, {
    legalMoves: state.legalMoves,
    ...(bounded ? { remaining, startedAt } : {}),
  });
  if (!current()) return;
  const decide = async (): Promise<AlternativeResult> => {
    if (!hasUsableScore(evaluation, bounded ? remaining : undefined))
      throw new Error('Pikafish returned no usable puzzle score');
    const pv = evaluation.lines[0]?.pvMoves ?? [];
    if (
      evaluation.replayed &&
      (evaluation.replayed.length !== pv.length ||
        evaluation.replayed.some((step, i) => step.move !== pv[i]) ||
        pv[0] !== evaluation.bestMove)
    )
      throw new Error('Pikafish replay does not match the final line');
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
        : (
            evaluation.replayed ??
            (await replayXiangqiVariation(history.initialFen, history.moves, history.ruleset!, pv)).moves
          ).map(move => move.state);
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
      exhausted:
        bounded && remaining > 0 && decision.result === 'fail' && evaluation.score.noMate === undefined,
    };
  };
  const result = await decide();
  return current() ? result : undefined;
}
