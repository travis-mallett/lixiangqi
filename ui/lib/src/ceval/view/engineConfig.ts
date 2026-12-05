import { banqiEngineName } from '../../game/aiLevel';
import { jieqiEngines, type JieqiEngineId } from '../engines/jieqiEngines';
import type { ArrowBudget } from './arrowCadence';
import type { EngineSettings } from './engineSettings';

export interface AnalysisEngineConfig {
  variant: 'banqi' | 'xiangqi' | 'jieqi' | 'minixiangqi' | 'manchu' | 'jungle' | 'janggi';
  name: string;
  candidateMoves: boolean;
  maxMultiPv: number;
  hiddenSettings: string[];
  search(settings: EngineSettings, line?: boolean): { depth: number };
  arrowBudget(settings: EngineSettings, line?: boolean): ArrowBudget;
  threads(settings: EngineSettings): number;
}

/** Capabilities of the engine builds shipped with the analysis board and Study. */
export function analysisEngineConfig(
  variant?: string,
  selected: JieqiEngineId = 'abjchess',
): AnalysisEngineConfig {
  const banqi = variant === 'banqi';
  const jieqi = variant === 'jieqi';
  const mini = variant === 'minixiangqi';
  const fairy = mini || variant === 'manchu' || variant === 'janggi';
  return {
    variant:
      variant === 'jungle'
        ? 'jungle'
        : banqi
          ? 'banqi'
          : jieqi
            ? 'jieqi'
            : mini
              ? 'minixiangqi'
              : variant === 'manchu' || variant === 'janggi'
                ? variant
                : 'xiangqi',
    name:
      variant === 'jungle'
        ? 'JungleFish'
        : banqi
          ? banqiEngineName
          : jieqi
            ? jieqiEngines[selected].name
            : fairy
              ? 'Fairy-Stockfish'
              : 'Pikafish',
    candidateMoves: jieqi || banqi,
    maxMultiPv: jieqi ? jieqiEngines[selected].multiPv : 5,
    hiddenSettings:
      variant === 'jungle'
        ? ['use-cloud']
        : banqi
          ? ['use-cloud', 'lines-preview', 'depth', 'hash']
          : jieqi
            ? [
                'use-cloud',
                'threads',
                'lines-preview',
                ...(jieqiEngines[selected].multiPv === 1 ? ['multipv'] : []),
              ]
            : fairy
              ? ['use-cloud']
              : [],
    search: (settings: EngineSettings, line = false) => ({
      depth: line && variant !== 'jungle' ? Math.min(settings.depth, 18) : settings.depth,
    }),
    arrowBudget: (settings: EngineSettings, line = false) =>
      line && variant !== 'jungle' ? Math.min(settings.depth, 18) : settings.depth,
    threads: (settings: EngineSettings) => (jieqi ? 1 : settings.threads),
  };
}
