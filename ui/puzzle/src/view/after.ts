import { licon } from 'lib/licon';
import { type VNode, type MaybeVNodes, bind, hl, icon } from 'lib/view';

import type PuzzleCtrl from '../ctrl';

export const renderVote = (ctrl: PuzzleCtrl): VNode =>
  hl('div.puzzle__vote', [
    ctrl.session.isNew() &&
      ctrl.data.user?.provisional &&
      hl('div.puzzle__vote__help', i18n.puzzle.didYouLikeThisPuzzle),
    hl('div.puzzle__vote__buttons', [
      hl('button.button.button-empty.vote-up', {
        class: { active: ctrl.voted === true },
        attrs: { title: i18n.puzzle.upVote },
        hook: bind('click', () => ctrl.vote(true)),
      }),
      hl('button.button.button-empty.vote-down', {
        class: { active: ctrl.voted === false },
        attrs: { title: i18n.puzzle.downVote },
        hook: bind('click', () => ctrl.vote(false)),
      }),
    ]),
  ]);

export const renderStreak = (ctrl: PuzzleCtrl): MaybeVNodes => [
  hl('div.complete', [
    hl('span.game-over', 'GAME OVER'),
    hl('span', i18n.puzzle.yourStreakX.asArray(hl('strong', `${ctrl.streak?.data.index ?? 0}`))),
  ]),
  hl('a.continue', { attrs: { href: ctrl.routerWithLang('/streak') } }, [
    icon(licon.PlayTriangle)(),
    i18n.puzzle.newStreak,
  ]),
];
