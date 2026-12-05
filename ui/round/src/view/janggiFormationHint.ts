import { h, thunk, type VNode } from 'snabbdom';

import { isPlayerPlaying } from 'lib/game';

import type RoundController from '../ctrl';

const selector = 'span.janggi-formation-hint';

export function janggiFormationHint(ctrl: RoundController): VNode | undefined {
  const { data } = ctrl;
  if (!data.janggiSetup || data.janggiSetup === data.player.color || !isPlayerPlaying(data)) return;
  return thunk(selector, mountHint, [ctrl]);
}

function mountHint(ctrl: RoundController): VNode {
  let hint: HTMLElement;
  let timer: Timeout | undefined;
  const show = (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof HTMLElement) || !event.target.closest('cg-board'))
      return;
    hint.textContent = i18n.site.janggiWaiting;
    clearTimeout(timer);
    timer = setTimeout(() => (hint.textContent = ''), 3500);
  };
  return h(selector, {
    attrs: { role: 'status', dir: 'auto' },
    hook: {
      insert: vnode => {
        hint = vnode.elm as HTMLElement;
        ctrl.board.element.addEventListener('pointerdown', show, { passive: true });
      },
      destroy: () => {
        ctrl.board.element.removeEventListener('pointerdown', show);
        clearTimeout(timer);
      },
    },
  });
}
