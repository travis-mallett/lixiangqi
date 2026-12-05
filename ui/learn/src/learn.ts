import { mountCourse } from './course/mount';
import type { CourseServerOpts } from './course/types';
import { buildXiangqiCourse } from './courses/xiangqi';

export type { LearnPrefs, LearnProgress, StageProgress } from './course/types';

export function initModule(opts: CourseServerOpts) {
  return mountCourse(buildXiangqiCourse, opts);
}
