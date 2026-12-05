import { mountCourse } from './course/mount';
import type { CourseServerOpts } from './course/types';
import { buildJungleCourse } from './courses/jungle';

export function initModule(opts: CourseServerOpts) {
  return mountCourse(buildJungleCourse, opts);
}
