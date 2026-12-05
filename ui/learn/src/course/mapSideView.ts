import { h, type VNode } from 'snabbdom';

import { licon } from 'lib/licon';
import { bind, confirm, icon } from 'lib/view';

import type { CourseCtrl } from './ctrl';
import { makeStars } from './progressView';
import { hashHref, hashNavigate } from './routing';
import { stageRank } from './score';
import type { SideCtrl } from './sideCtrl';

export function mapSideView(ctrl: CourseCtrl): VNode {
  return ctrl.inStage() ? renderInStage(ctrl.sideCtrl) : renderHome(ctrl.sideCtrl);
}

function renderInStage(ctrl: SideCtrl): VNode {
  const { course } = ctrl.opts;
  return h('nav.learn__side-map', { attrs: { 'aria-label': course.curriculumLabel } }, [
    h('div.stages', [
      h(
        'a.back',
        {
          attrs: { href: course.basePath },
          hook: bind('click', e => {
            e.preventDefault();
            hashNavigate();
          }),
        },
        [h('img', { attrs: { alt: '', src: course.decoration.src } }), h('span', i18n.site.menu)],
      ),
      ...course.categs.map((category, categoryId) =>
        h('div.categ', { class: { active: categoryId === ctrl.categId() } }, [
          h(
            'h2',
            {
              attrs: { tabindex: 0, 'aria-expanded': categoryId === ctrl.categId() },
              on: {
                click: () => ctrl.categId(categoryId),
                keydown: (event: KeyboardEvent) => {
                  if (event.key === 'Enter' || event.code === 'Space') {
                    event.preventDefault();
                    ctrl.categId(categoryId);
                  }
                },
              },
            },
            [category.name, icon(licon.GreaterThan)('.chevron')],
          ),
          h(
            'div.categ_stages',
            category.stages.map(stage => {
              const current = stage.id === ctrl.activeStageId();
              const done = !stage.comingSoon && ctrl.ctrl.isStageIdComplete(stage.id);
              const progress = ctrl.ctrl.stageProgress(stage);
              const status = stage.comingSoon
                ? 'future.coming-soon'
                : done
                  ? 'done'
                  : progress[0]
                    ? 'ongoing'
                    : 'future';
              const children = [
                h('img', { attrs: { src: stage.image, alt: '' } }),
                h('span', stage.title),
                done
                  ? h(
                      'span.stage__summary',
                      makeStars(stageRank(stage, ctrl.data.stages[stage.storageKey]?.scores ?? [])),
                    )
                  : progress[0]
                    ? h('span.stage__summary', progress.join(' / '))
                    : null,
              ];
              return stage.comingSoon
                ? h(`div.stage.${status}`, { attrs: { 'aria-disabled': 'true' } }, children)
                : h(
                    `a.stage.${status}`,
                    { class: { active: current }, attrs: { href: hashHref(course.basePath, stage.id) } },
                    children,
                  );
            }),
          ),
        ]),
      ),
    ]),
  ]);
}

function renderHome(ctrl: SideCtrl): VNode {
  const { course } = ctrl.opts;
  const progress = ctrl.progress();
  return h('aside.learn__side-home', [
    h('div.learn__side-home__header', [
      h('img.decoration', {
        attrs: {
          alt: course.decoration.alt,
          src: course.decoration.src,
        },
      }),
      h('div.learn__side-home__title', [h('h1', course.title), h('h2', course.subtitle)]),
    ]),
    h('div.progress', [
      h('div.text', course.labels.progressComplete(progress)),
      h('div.bar', { style: { width: `${progress}%` } }),
    ]),
    progress > 0
      ? h(
          'div.actions',
          h(
            'button.confirm',
            {
              hook: bind('click', async () => {
                if (await confirm(course.labels.resetConfirm)) ctrl.reset();
              }),
            },
            course.labels.resetProgress,
          ),
        )
      : null,
  ]);
}
