import { colors, type EngineLine, type State } from './types';

// KingdomFish's shared-result utilities are ordered Wei, Wu, Shu.
export function balanceShares({ utility }: Pick<EngineLine, 'utility'>): number[] {
  const total = utility.reduce((sum, value) => sum + value, 0);
  if (
    utility.length !== colors.length ||
    !utility.every(value => Number.isFinite(value) && value >= 0) ||
    !total
  )
    throw new Error('Invalid KingdomFish utility vector');
  return utility.map(value => (100 * value) / total);
}

export function terminalShares(state: State): number[] | undefined {
  if (!state.ending) return;
  const winners = state.ending.winners;
  return colors.map(color => (winners.includes(color) ? 100 / winners.length : 0));
}

export interface Evaluation {
  shares: number[];
  depth: number;
}

export function validEvaluation(value: Evaluation): boolean {
  return (
    !!value &&
    Number.isInteger(value.depth) &&
    value.depth >= 0 &&
    value.depth <= 6 &&
    Array.isArray(value.shares) &&
    value.shares.length === 3 &&
    value.shares.every(n => Number.isFinite(n) && n >= 0 && n <= 100) &&
    Math.abs(value.shares.reduce((a, b) => a + b, 0) - 100) < 0.001
  );
}
