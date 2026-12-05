import { BANQI_START_FEN } from './banqi';
import { JANGGI_START_FEN } from './janggi';
import { JIEQI_START_FEN } from './jieqi';
import { JUNGLE_START_FEN } from './jungle';
import { MANCHU_START_FEN } from './manchu';
import { MINI_XIANGQI_START_FEN } from './minixiangqi';
import { XIANGQI_START_FEN } from './xiangqi';

export type AnalysisVariant =
  | 'xiangqi'
  | 'banqi'
  | 'jieqi'
  | 'minixiangqi'
  | 'jungle'
  | 'janggi'
  | 'manchu'
  | 'threeKingdoms';

export function analysisStartFen(variant?: string): string {
  if (variant === 'banqi') return BANQI_START_FEN;
  if (variant === 'jieqi') return JIEQI_START_FEN;
  if (variant === 'minixiangqi') return MINI_XIANGQI_START_FEN;
  if (variant === 'jungle') return JUNGLE_START_FEN;
  if (variant === 'janggi') return JANGGI_START_FEN;
  if (variant === 'manchu') return MANCHU_START_FEN;
  return XIANGQI_START_FEN;
}
