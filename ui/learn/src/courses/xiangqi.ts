import { requestXiangqi, type RulesState } from 'xiangqi';

import {
  buildCourseDefinition,
  type CourseDefinition,
  type CourseFrame,
  type CourseLevel,
  type RawCourseCategory,
} from '../course/types';
import { categs } from '../stage/list';

interface LessonValidation {
  positions: RulesState[];
  notations: string[];
}

export function buildXiangqiCourse(basePath = '/learn'): CourseDefinition {
  const rawCategs: RawCourseCategory[] = categs.map(category => ({
    key: category.key,
    name: category.name,
    description: category.description,
    stages: category.stages.map(stage => ({
      key: stage.key,
      code: stage.code,
      title: stage.title,
      subtitle: stage.subtitle,
      image: stage.image,
      intro: stage.intro,
      complete: stage.complete,
      comingSoon: stage.comingSoon,
      levels: stage.levels.map(
        (level): CourseLevel => ({
          id: level.id,
          key: `${stage.key}-${level.id}`,
          title: level.title,
          goal: level.goal,
          explanation: level.explanation,
          fen: level.fen,
          color: level.color,
          notation: level.notation,
          culture: level.culture,
          steps: level.reading
            ? [{ kind: 'reading' }]
            : level.moves.map(answer => ({ kind: 'move', answer })),
        }),
      ),
    })),
  }));

  return buildCourseDefinition(
    {
      id: 'xiangqi',
      basePath,
      boardAspectRatio: 0.9,
      boardClass: 'xiangqi9x10',
      title: 'Fundamentals of Xiangqi',
      subtitle: 'Learn by playing',
      curriculumLabel: 'Xiangqi curriculum',
      decoration: {
        src: site.asset.url('images/learn/xiangqi/board.svg'),
        alt: 'Xiangqi board with river and palaces',
      },
      loadFrames: async (level): Promise<CourseFrame[]> => {
        const moves = level.steps.flatMap(step => (step.kind === 'move' ? [step.answer] : []));
        const result = await requestXiangqi<LessonValidation>('/learn/validate', {
          initialFen: level.fen,
          moves,
        });
        return result.positions;
      },
      labels: {
        lessonKicker: (levelId, totalLevels) => `Lesson ${levelId} of ${totalLevels}`,
        lessonCount: (done, total) => `${done} / ${total} lessons`,
        comingSoon: 'Coming Soon',
        completeLabel: 'Complete',
        progressComplete: percent => `${percent}% complete`,
        resetProgress: 'Reset my progress',
        resetConfirm: 'Reset all Fundamentals of Xiangqi progress?',
        allLessons: 'All lessons',
        guidedReadingChip: 'Guided reading',
        moveStarChip: 'Play the gold-star move',
        selectSquareChip: 'Select the target square',
        chooseAnswerChip: 'Choose the answer',
        followGoldStar: 'Follow the arrow to the gold star.',
        selectTargetSquare: 'Select the target point on the board.',
        iUnderstand: 'I understand',
        defaultMistake: 'That path does not match this example.',
        resetPosition: 'Reset position',
        replayLesson: 'Replay',
        lessonComplete: 'Lesson complete',
        sectionComplete: 'Course section complete',
        nextLesson: 'Next lesson',
        nextSection: 'Next section',
        cultureHeading: 'Culture & language',
        validatingHeading: 'Checking this lesson with the Xiangqi rules engine…',
        validatingInline: 'Validating position…',
        validationRejectedHeading: 'This lesson position was rejected',
        validationUnavailable: 'Lesson unavailable until its position passes Xiangqi validation.',
        checkAgain: 'Check again',
      },
    },
    rawCategs,
  );
}
