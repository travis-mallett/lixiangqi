import type { CourseStage } from './types';

// The original learn bonuses (500/300/100), normalized to the existing course's
// 100-point score contract so previously earned progress retains its value.
export const levelScore = (mistakes: number, steps: number): number =>
  mistakes === 0 ? 100 : mistakes <= Math.max(1, steps / 8) ? 60 : 20;

export const levelRank = (score: number): number => (score >= 100 ? 1 : score >= 60 ? 2 : 3);

export const stageRank = (stage: CourseStage, scores: number[]): number => {
  const total = scores.reduce((sum, score) => sum + score, 0);
  const max = stage.levels.length * 100;
  return total >= max ? 1 : total >= max - Math.max(40, stage.levels.length * 30) ? 2 : 3;
};
