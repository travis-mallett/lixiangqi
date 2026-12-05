import { h, type VNode } from 'snabbdom';

import { licon } from 'lib/licon';
import { icon } from 'lib/view';

import { hashHref } from './routing';
import type { RunCtrl } from './runCtrl';
import { levelRank } from './score';

export const makeStars = (rank: number): VNode =>
  h(
    `span.stars.st${4 - rank}`,
    Array.from({ length: 4 - rank }, () => icon(licon.Star)()),
  );

export function progressView(ctrl: RunCtrl): VNode {
  return h(
    'nav.progress',
    { attrs: { 'aria-label': ctrl.course.curriculumLabel } },
    ctrl.stage.levels.map(level => {
      const score = ctrl.score(level);
      const status = level.id === ctrl.level.id ? 'active' : score ? 'done' : 'future';
      return h(
        `a.${status}`,
        {
          attrs: {
            href: hashHref(ctrl.course.basePath, ctrl.stage.id, level.id),
            'aria-label': `${level.id}. ${level.title}`,
          },
        },
        score ? makeStars(levelRank(score)) : h('span.id', String(level.id)),
      );
    }),
  );
}
