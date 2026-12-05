import {
  attributesModule,
  classModule,
  eventListenersModule,
  init,
  propsModule,
  styleModule,
} from 'snabbdom';

import { CourseCtrl } from './ctrl';
import makeCourseStorage from './storage';
import type { CourseDefinition, CourseOpts, CourseServerOpts } from './types';
import { courseView } from './view';

const patch = init([classModule, attributesModule, propsModule, eventListenersModule, styleModule]);

export function mountCourse(
  buildCourse: (basePath: string) => CourseDefinition,
  { data, basePath, pref }: CourseServerOpts,
): Record<string, never> {
  const course = buildCourse(basePath || window.location.pathname);
  const storage = makeCourseStorage(course.id, data);
  const opts: CourseOpts = {
    course,
    storage,
    stageId: null,
    levelId: null,
    pref,
  };
  const ctrl = new CourseCtrl(opts, redraw);

  const element = document.getElementById('learn-app')!;
  element.innerHTML = '';
  const inner = document.createElement('div');
  element.appendChild(inner);
  let vnode = patch(inner, courseView(ctrl));

  function redraw() {
    vnode = patch(vnode, courseView(ctrl));
  }

  redraw();

  return {};
}
