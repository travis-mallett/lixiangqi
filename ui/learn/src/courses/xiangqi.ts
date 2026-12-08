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
      title: i18n.xiangqiLearn.xiangqiCourseTitle,
      subtitle: i18n.xiangqiLearn.xiangqiCourseSubtitle,
      curriculumLabel: i18n.xiangqiLearn.xiangqiCourseCurriculumLabel,
      decoration: {
        src: site.asset.url('images/learn/xiangqi/board.svg'),
        alt: i18n.xiangqiLearn.xiangqiCourseAlt,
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
        lessonKicker: (levelId, totalLevels) =>
          i18n.xiangqiLearn.xiangqiCourseLessonKicker(levelId, totalLevels),
        lessonCount: (done, total) => i18n.xiangqiLearn.xiangqiCourseLessonCount(done, total),
        comingSoon: i18n.xiangqiLearn.xiangqiCourseComingSoon,
        completeLabel: i18n.xiangqiLearn.xiangqiCourseCompleteLabel,
        progressComplete: percent => i18n.xiangqiLearn.xiangqiCourseProgressComplete(`${percent}%`),
        resetProgress: i18n.learn.resetMyProgress,
        resetConfirm: i18n.xiangqiLearn.xiangqiCourseResetConfirm,
        allLessons: i18n.xiangqiLearn.xiangqiCourseAllLessons,
        guidedReadingChip: i18n.xiangqiLearn.xiangqiCourseGuidedReadingChip,
        moveStarChip: i18n.xiangqiLearn.xiangqiCourseMoveStarChip,
        selectSquareChip: i18n.xiangqiLearn.xiangqiCourseSelectSquareChip,
        chooseAnswerChip: i18n.xiangqiLearn.xiangqiCourseChooseAnswerChip,
        followGoldStar: i18n.xiangqiLearn.xiangqiCourseFollowGoldStar,
        selectTargetSquare: i18n.xiangqiLearn.xiangqiCourseSelectTargetSquare,
        iUnderstand: i18n.xiangqiLearn.xiangqiCourseIUnderstand,
        defaultMistake: i18n.xiangqiLearn.xiangqiCourseDefaultMistake,
        resetPosition: i18n.xiangqiLearn.xiangqiCourseResetPosition,
        replayLesson: i18n.xiangqiLearn.xiangqiCourseReplayLesson,
        lessonComplete: i18n.xiangqiLearn.xiangqiCourseLessonComplete,
        sectionComplete: i18n.xiangqiLearn.xiangqiCourseSectionComplete,
        nextLesson: i18n.xiangqiLearn.xiangqiCourseNextLesson,
        nextSection: i18n.xiangqiLearn.xiangqiCourseNextSection,
        cultureHeading: i18n.xiangqiLearn.xiangqiCourseCultureHeading,
        validatingHeading: i18n.xiangqiLearn.xiangqiCourseValidatingHeading,
        validatingInline: i18n.xiangqiLearn.xiangqiCourseValidatingInline,
        validationRejectedHeading: i18n.xiangqiLearn.xiangqiCourseValidationRejectedHeading,
        validationUnavailable: i18n.xiangqiLearn.xiangqiCourseValidationUnavailable,
        checkAgain: i18n.xiangqiLearn.xiangqiCourseCheckAgain,
      },
    },
    rawCategs,
  );
}
