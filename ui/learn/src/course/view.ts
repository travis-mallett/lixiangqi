import { h, type VNode } from 'snabbdom';

import type { CourseCtrl } from './ctrl';
import { mapSideView } from './mapSideView';
import { makeStars } from './progressView';
import { hashHref } from './routing';
import { runView } from './runView';
import { stageRank } from './score';

export const courseView = (ctrl: CourseCtrl): VNode => (ctrl.inStage() ? runView(ctrl) : mapView(ctrl));

const mapView = (ctrl: CourseCtrl): VNode =>
  h('div.learn.learn--map', { attrs: { 'data-course': ctrl.course.id } }, [
    h('div.learn__side', mapSideView(ctrl)),
    h(
      'main.learn__main.learn-stages',
      ctrl.course.categs.map(category =>
        h('section.categ', { attrs: { id: category.key } }, [
          h('h2', category.name),
          h(
            'div.categ_stages',
            category.stages.map(stage => {
              const progress = ctrl.stageProgress(stage);
              const complete = !stage.comingSoon && ctrl.isStageIdComplete(stage.id);
              const previous = ctrl.course.availableStages[ctrl.course.availableStages.indexOf(stage) - 1];
              const status = complete
                ? 'done'
                : !stage.comingSoon && (!previous || ctrl.isStageIdComplete(previous.id) || progress[0])
                  ? 'ongoing'
                  : 'future';
              return h(
                `${stage.comingSoon ? 'article' : 'a'}.stage.${status}`,
                {
                  class: { 'coming-soon': !!stage.comingSoon },
                  attrs: stage.comingSoon
                    ? { 'aria-disabled': 'true' }
                    : { href: hashHref(ctrl.course.basePath, stage.id) },
                },
                [
                  status !== 'future'
                    ? h(
                        'span.ribbon-wrapper',
                        h(
                          `span.ribbon.${status}`,
                          status === 'done'
                            ? makeStars(stageRank(stage, ctrl.data.stages[stage.storageKey]?.scores ?? []))
                            : progress[0]
                              ? progress.join(' / ')
                              : i18n.learn.play,
                        ),
                      )
                    : null,
                  h('img', { attrs: { src: stage.image, alt: '' } }),
                  h('div.text', [
                    h('h3', stage.title),
                    h('p.subtitle', stage.subtitle),
                    stage.comingSoon ? h('p', ctrl.course.labels.comingSoon) : null,
                  ]),
                  status === 'ongoing' ? h('div.attention-effect') : null,
                ],
              );
            }),
          ),
        ]),
      ),
    ),
  ]);
