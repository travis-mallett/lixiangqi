import { appearanceAssets } from '@lixiangqi/board';

import { variantAppearance } from 'lib/variantAppearance';

import {
  buildCourseDefinition,
  type CourseDefinition,
  type CourseFrame,
  type CourseLevel,
  type CourseStep,
  type RawCourseCategory,
  type RawCourseStage,
} from '../course/types';
import bookOpenings from '../jungle/bookOpenings.json' with { type: 'json' };
import rawCourse from '../jungle/course.json' with { type: 'json' };
import endgameBasics from '../jungle/endgameBasics.json' with { type: 'json' };
import killingMethods from '../jungle/killingMethods.json' with { type: 'json' };
import rawPositions from '../jungle/positions.json' with { type: 'json' };
import tactics from '../jungle/tactics.json' with { type: 'json' };

type RawJungleAction = (
  | { kind: 'square'; answer: string }
  | { kind: 'move'; answer: string; wrongMoves?: string[] }
  | { kind: 'choice'; answer: number; choices: string[] }
) & { prompt?: string; mistake?: string; hint?: string };

interface RawJungleLevel {
  id: string;
  title: string;
  intro: string;
  goal: string;
  mistake: string;
  success: string;
  fen: string;
  history?: string[];
  orientation: 'red' | 'black';
  actions: RawJungleAction[];
  marks?: string[];
}

interface RawJungleStage {
  id: string;
  title: string;
  comingSoon?: boolean;
  levels: RawJungleLevel[];
}

const snapshots: Record<string, CourseFrame[]> = rawPositions;

const LEVEL_NOTATIONS: Record<string, string> = {
  coordinates: 'c3c7',
  humanReplay: '24... b1b2 · 25. g7f7',
  agreement: '29. e8f8 · ½–½',
  final: '1. a2a3',
};

export function buildJungleCourse(basePath = '/learn/jungle'): CourseDefinition {
  const tr = i18n.jungleLearn;
  const s = (value: unknown): string => String(value);
  const label = (key: string): string => s(tr[key as keyof I18n['jungleLearn']]);

  const pieceIcon = (role: string): string => {
    const selectedSet = variantAppearance('jungle').pieceSet;
    const catalog = appearanceAssets('jungle').pieceSets;
    const set = catalog.find(entry => entry.key === selectedSet) ?? catalog[0];
    return site.asset.url(set.variants.jungle.faces.red[role]);
  };

  const animalNames: Record<string, string> = {
    rat: s(tr.animalRat),
    cat: s(tr.animalCat),
    dog: s(tr.animalDog),
    wolf: s(tr.animalWolf),
    leopard: s(tr.animalLeopard),
    tiger: s(tr.animalTiger),
    lion: s(tr.animalLion),
    elephant: s(tr.animalElephant),
  };

  const translateStep = (action: RawJungleAction): CourseStep => {
    const prompt = action.prompt ? label(action.prompt) : undefined;
    const mistake = action.mistake ? label(action.mistake) : undefined;
    const hint = action.hint ? label(action.hint) : undefined;
    if (action.kind === 'choice') {
      return {
        kind: 'choice',
        choices: action.choices.map(label),
        answer: action.answer,
        prompt,
        mistake,
        hint,
      };
    }
    if (action.kind === 'square') {
      return { kind: 'square', answer: action.answer, prompt, mistake, hint };
    }
    return {
      kind: 'move',
      answer: action.answer,
      wrongMoves: action.wrongMoves,
      prompt,
      mistake,
      hint,
    };
  };

  const stageMeta: Record<string, { code: string; subtitle: string; image: string }> = {
    board: {
      code: '1.1',
      subtitle: s(tr.boardSubtitle),
      image: site.asset.url('images/learn/jungle/board.svg'),
    },
    movement: {
      code: '1.2',
      subtitle: s(tr.movementSubtitle),
      image: pieceIcon('elephant'),
    },
    rivers: {
      code: '1.3',
      subtitle: s(tr.riversSubtitle),
      image: pieceIcon('tiger'),
    },
    traps: {
      code: '1.4',
      subtitle: s(tr.trapsSubtitle),
      image: pieceIcon('wolf'),
    },
    results: {
      code: '1.5',
      subtitle: s(tr.resultsSubtitle),
      image: pieceIcon('lion'),
    },
    notation: {
      code: '1.6',
      subtitle: s(tr.notationSubtitle),
      image: pieceIcon('rat'),
    },
    'open-entrance': { code: '2.1', subtitle: s(tr.openEntranceSub), image: pieceIcon('cat') },
    'remove-guard': { code: '2.2', subtitle: s(tr.removeGuardSub), image: pieceIcon('lion') },
    'deflect-guard': { code: '2.3', subtitle: s(tr.deflectGuardSub), image: pieceIcon('leopard') },
    tactics: {
      code: '3.1',
      subtitle: s(tr.tacticsSubtitle),
      image: pieceIcon('tiger'),
    },
    'endgame-races': { code: '4.1', subtitle: s(tr.endRaceSub), image: pieceIcon('wolf') },
    'endgame-opposition': { code: '4.2', subtitle: s(tr.endOppositionSub), image: pieceIcon('tiger') },
    'endgame-defense': { code: '4.3', subtitle: s(tr.endDefenseSub), image: pieceIcon('cat') },
    'book-edge-rat': { code: '5.1', subtitle: s(tr.bookEdgeSub), image: pieceIcon('rat') },
    'book-inside-lion': { code: '5.2', subtitle: s(tr.bookInsideSub), image: pieceIcon('lion') },
  };

  const rawStagesByKey: Record<string, RawCourseStage> = Object.fromEntries(
    (
      [
        ...rawCourse,
        ...killingMethods.stages.map(stage => ({ ...stage, comingSoon: killingMethods.comingSoon })),
        tactics,
        ...endgameBasics,
        ...bookOpenings,
      ] as RawJungleStage[]
    ).map(stage => {
      const meta = stageMeta[stage.id];
      const mapped: RawCourseStage = {
        key: stage.id,
        code: meta.code,
        title: label(stage.title),
        subtitle: meta.subtitle,
        image: meta.image,
        intro: meta.subtitle,
        complete: s(tr.sectionComplete),
        comingSoon: stage.comingSoon,
        levels: stage.levels.map(
          (level, index): CourseLevel => ({
            id: index + 1,
            key: level.id,
            title: label(level.title),
            goal: label(level.goal),
            explanation: label(level.intro),
            fen: level.fen,
            history: level.history,
            color: level.orientation,
            marks: level.marks,
            notation: LEVEL_NOTATIONS[level.id],
            mistake: label(level.mistake),
            success: label(level.success),
            defaultOpenTool: level.id === 'start' || level.id === 'ranks' ? 'ranks' : undefined,
            steps: level.actions.map(translateStep),
          }),
        ),
      };
      return [stage.id, mapped];
    }),
  );

  const mountain = site.asset.url('images/learn/xiangqi/mountain.svg');
  const comingSoon = (code: string, title: string, subtitle: string): RawCourseStage => ({
    key: `coming-${code}`,
    code,
    title,
    subtitle,
    image: mountain,
    intro: subtitle,
    complete: '',
    levels: [],
    comingSoon: true,
  });

  const rawCategs: RawCourseCategory[] = [
    {
      key: 'board-ranks',
      name: s(tr.chapterBoardName),
      description: s(tr.chapterBoardDesc),
      stages: [rawStagesByKey.board, rawStagesByKey.movement],
    },
    {
      key: 'terrain',
      name: s(tr.chapterTerrainName),
      description: s(tr.chapterTerrainDesc),
      stages: [rawStagesByKey.rivers, rawStagesByKey.traps],
    },
    {
      key: 'results-notation',
      name: s(tr.chapterResultsName),
      description: s(tr.chapterResultsDesc),
      stages: [rawStagesByKey.results, rawStagesByKey.notation],
    },
    {
      key: 'basic-killing-methods',
      name: s(tr.chapterKillingName),
      description: s(tr.chapterKillingDesc),
      stages: [
        rawStagesByKey['open-entrance'],
        rawStagesByKey['remove-guard'],
        rawStagesByKey['deflect-guard'],
      ],
    },
    {
      key: 'basic-tactics',
      name: s(tr.chapterTacticsName),
      description: s(tr.chapterTacticsDesc),
      stages: [rawStagesByKey.tactics],
    },
    {
      key: 'endgame-basics',
      name: s(tr.endChapterTitle),
      description: s(tr.endChapterDesc),
      stages: endgameBasics.map(stage => rawStagesByKey[stage.id]),
    },
    {
      key: 'book-openings',
      name: s(tr.bookChapterTitle),
      description: s(tr.bookChapterDesc),
      stages: bookOpenings.map(stage => rawStagesByKey[stage.id]),
    },
    {
      key: 'road-ahead',
      name: s(tr.roadAheadName),
      description: s(tr.roadAheadDesc),
      stages: [
        comingSoon('6', s(tr.comingOpeningsTitle), s(tr.comingOpeningsSub)),
        comingSoon('7', s(tr.comingDenThreatsTitle), s(tr.comingDenThreatsSub)),
        comingSoon('8', s(tr.comingStrategyTitle), s(tr.comingStrategySub)),
        comingSoon('9', s(tr.comingMiddlegameTacticsTitle), s(tr.comingMiddlegameTacticsSub)),
      ],
    },
  ];

  const rankRoles = ['rat', 'cat', 'dog', 'wolf', 'leopard', 'tiger', 'lion', 'elephant'] as const;

  return buildCourseDefinition(
    {
      id: 'jungle',
      basePath,
      boardAspectRatio: 556.5 / 696.5,
      title: s(tr.courseTitle),
      subtitle: s(tr.courseSubtitle),
      curriculumLabel: s(tr.courseTitle),
      decoration: {
        src: site.asset.url('images/learn/jungle/board.svg'),
        alt: s(tr.courseTitle),
      },
      loadFrames: level => snapshots[level.key] ?? [],
      tools: {
        showMoveRecord: true,
        ranks: {
          id: 'ranks',
          title: s(tr.rankOrder),
          items: rankRoles.map((role, index) => ({
            role,
            rank: index + 1,
            name: animalNames[role],
            icon: () => pieceIcon(role),
          })),
        },
        boardKey: {
          id: 'board-key',
          title: s(tr.boardKey),
          sides: [s(i18n.site.red), s(i18n.site.black)],
          rows: [
            { label: s(tr.den), red: ['d1'], black: ['d9'] },
            { label: s(tr.traps), red: ['c1', 'd2', 'e1'], black: ['c9', 'd8', 'e9'] },
          ],
          groups: [
            {
              label: s(tr.rivers),
              items: [
                ['b', 'c'],
                ['e', 'f'],
              ].map(files => ({
                label: `${files[0]}4–${files[1]}6`,
                squares: files.flatMap(file => [4, 5, 6].map(rank => `${file}${rank}`)),
              })),
            },
            {
              label: s(tr.corridors),
              items: ['a', 'd', 'g'].map(file => ({
                label: `${file}4–${file}6`,
                squares: [4, 5, 6].map(rank => `${file}${rank}`),
              })),
            },
          ],
        },
        pieceNames: animalNames,
        positionsTitle: s(tr.positions),
      },
      labels: {
        hints: {
          practice: s(tr.practiceChip),
          showHint: s(tr.showHint),
          showAnswer: s(tr.showAnswer),
        },
        lessonKicker: (levelId, totalLevels, stepIndex, totalSteps) =>
          totalSteps > 1
            ? `${tr.lessonOf(levelId, totalLevels)} · ${tr.stepOf(stepIndex, totalSteps)}`
            : tr.lessonOf(levelId, totalLevels),
        lessonCount: (done, total) => tr.completedOf(done, total),
        comingSoon: s(tr.comingSoon),
        completeLabel: s(tr.sectionComplete),
        progressComplete: percent => i18n.learn.progressX(`${percent}%`),
        resetProgress: s(i18n.learn.resetMyProgress),
        resetConfirm: s(tr.resetConfirm),
        allLessons: s(i18n.learn.backToMenu),
        guidedReadingChip: s(tr.guidedReadingChip),
        moveStarChip: s(tr.moveStarChip),
        selectSquareChip: s(tr.selectSquareChip),
        chooseAnswerChip: s(tr.chooseAnswerChip),
        followGoldStar: s(tr.followGoldStar),
        selectTargetSquare: s(tr.tapSquare),
        iUnderstand: s(i18n.learn.letsGo),
        defaultMistake: s(i18n.learn.puzzleFailed),
        resetPosition: s(i18n.learn.retry),
        replayLesson: s(tr.playAgain),
        lessonComplete: s(tr.lessonComplete),
        sectionComplete: s(tr.sectionComplete),
        nextLesson: s(tr.nextExercise),
        nextSection: s(tr.nextSection),
        cultureHeading: 'Culture & language',
        validatingHeading: '',
        validatingInline: '',
        validationRejectedHeading: '',
        validationUnavailable: '',
        checkAgain: s(i18n.learn.retry),
      },
    },
    rawCategs,
  );
}
