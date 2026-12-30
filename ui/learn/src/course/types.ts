import type { Coords } from 'lib/prefs';

import type { CourseStorage } from './storage';

export type LearnerColor = 'red' | 'black';

export type CourseStep = (
  | { kind: 'reading' }
  | { kind: 'move'; answer: string; wrongMoves?: string[] }
  | { kind: 'square'; answer: string }
  | { kind: 'choice'; choices: string[]; answer: number }
) & {
  prompt?: string;
  mistake?: string;
  // A practice step: offer this clue before revealing its board answer.
  hint?: string;
};

export interface CourseFrame {
  fen: string;
  legalMoves: string[];
}

export interface CourseLevel {
  id: number;
  key: string;
  title: string;
  goal: string;
  explanation: string;
  fen: string;
  history?: string[];
  color: LearnerColor;
  steps: CourseStep[];
  marks?: string[];
  notation?: string;
  culture?: string;
  mistake?: string;
  success?: string;
  defaultOpenTool?: string;
}

export interface RawCourseStage {
  key: string;
  code: string;
  title: string;
  subtitle: string;
  image: string;
  intro: string;
  complete: string;
  levels: CourseLevel[];
  comingSoon?: boolean;
}

export interface CourseStage extends RawCourseStage {
  id: number;
  storageKey: string;
}

export interface RawCourseCategory {
  key: string;
  name: string;
  description: string;
  stages: RawCourseStage[];
}

export interface CourseCategory {
  key: string;
  name: string;
  description: string;
  stages: CourseStage[];
}

export interface CourseLandmarkRow {
  label: string;
  red: string[];
  black: string[];
}

export interface CourseLandmarkGroup {
  label: string;
  items: { label: string; squares: string[] }[];
}

export interface CourseRankItem {
  role: string;
  rank: number;
  name: string;
  icon: () => string;
}

export interface CourseTools {
  showMoveRecord?: boolean;
  ranks?: {
    id: string;
    title: string;
    items: CourseRankItem[];
  };
  boardKey?: {
    id: string;
    title: string;
    sides: [string, string];
    rows: CourseLandmarkRow[];
    groups: CourseLandmarkGroup[];
  };
  pieceNames?: Record<string, string>;
  positionsTitle?: string;
}

export interface CourseLabels {
  hints?: { practice: string; showHint: string; showAnswer: string };
  lessonKicker: (levelId: number, totalLevels: number, stepIndex: number, totalSteps: number) => string;
  lessonCount: (done: number, total: number) => string;
  comingSoon: string;
  completeLabel: string;
  progressComplete: (percent: number) => string;
  resetProgress: string;
  resetConfirm: string;
  allLessons: string;
  guidedReadingChip: string;
  moveStarChip: string;
  selectSquareChip: string;
  chooseAnswerChip: string;
  followGoldStar: string;
  selectTargetSquare: string;
  iUnderstand: string;
  defaultMistake: string;
  resetPosition: string;
  replayLesson: string;
  lessonComplete: string;
  sectionComplete: string;
  nextLesson: string;
  nextSection: string;
  cultureHeading: string;
  validatingHeading: string;
  validatingInline: string;
  validationRejectedHeading: string;
  validationUnavailable: string;
  checkAgain: string;
}

export interface CourseMetadata {
  id: string;
  basePath: string;
  boardAspectRatio: number;
  boardClass?: string;
  title: string;
  subtitle: string;
  curriculumLabel: string;
  decoration: {
    src: string;
    alt: string;
  };
  loadFrames: (level: CourseLevel) => Promise<CourseFrame[]> | CourseFrame[];
  tools?: CourseTools;
  labels: CourseLabels;
}

export interface CourseDefinition extends CourseMetadata {
  categs: CourseCategory[];
  stages: CourseStage[];
  availableStages: CourseStage[];
  stageById: Record<number, CourseStage>;
  stageByKey: Record<string, CourseStage>;
  totalInteractiveLevels: number;
  stageIdToCategId: (id: number) => number | undefined;
}

export interface StageProgress {
  scores: number[];
}

export interface LearnProgress {
  _id?: string;
  stages: Record<string, StageProgress>;
}

export interface LearnPrefs {
  coords: Coords;
  highlight: boolean;
  destination: boolean;
}

export interface CourseServerOpts {
  data?: LearnProgress;
  basePath?: string;
  pref: LearnPrefs;
}

export interface CourseOpts {
  course: CourseDefinition;
  storage: CourseStorage;
  stageId: number | null;
  levelId: number | null;
  pref: LearnPrefs;
}

export function buildCourseDefinition(
  meta: CourseMetadata,
  rawCategs: RawCourseCategory[],
): CourseDefinition {
  let nextStageId = 1;
  const categs: CourseCategory[] = rawCategs.map(category => ({
    ...category,
    stages: category.stages.map(stage => ({
      ...stage,
      id: nextStageId++,
      storageKey: meta.id === 'xiangqi' ? stage.key : `${meta.id}:${stage.key}`,
    })),
  }));
  const stages = categs.flatMap(category => category.stages);
  const availableStages = stages.filter(stage => !stage.comingSoon);
  const stageById: Record<number, CourseStage> = Object.fromEntries(stages.map(stage => [stage.id, stage]));
  const stageByKey: Record<string, CourseStage> = Object.fromEntries(stages.map(stage => [stage.key, stage]));
  const totalInteractiveLevels = availableStages.reduce((sum, stage) => sum + stage.levels.length, 0);
  const stageIdToCategId = (id: number): number | undefined => {
    const found = categs.findIndex(category => category.stages.some(stage => stage.id === id));
    return found >= 0 ? found : undefined;
  };
  return {
    ...meta,
    categs,
    stages,
    availableStages,
    stageById,
    stageByKey,
    totalInteractiveLevels,
    stageIdToCategId,
  };
}
