import { h } from 'snabbdom';

import { isTouchDevice } from 'lib/device';
import { formatClock } from 'lib/setup/timeControl';
import { activateRow, bind, bindNonPassive } from 'lib/view';

import type LobbyController from '@/ctrl';
import type { Hook } from '@/interfaces';

import * as hookRepo from '../../hookRepo';
import { seekBody } from '../correspondence';
import { isStandardVariant, offerHead, offerVariant, tds, variantDivider } from '../util';
import { variantPreviewHook } from '../variantPreview';

function renderHook(ctrl: LobbyController, hook: Hook) {
  return h(
    `tr.hook.${hook.action}`,
    {
      key: hook.id,
      hook: bindNonPassive('keydown', activateRow),
      class: { disabled: !!hook.disabled },
      attrs: {
        role: hook.disabled ? false : 'button',
        tabindex: hook.disabled ? false : 0,
        title: hook.disabled ? '' : hook.action === 'join' ? i18n.site.joinTheGame : i18n.site.cancel,
        'data-id': hook.id,
      },
    },
    tds([
      ctrl.me
        ? h('span.ulink.ulpt.mobile-powertip', { attrs: { 'data-href': `/@/${hook.u}` } }, hook.u)
        : i18n.site.anonymous,
      hook.rank || '',
      h('span', [
        formatClock(hook.clock, hook.moveTime),
        hook.rankTrack && h('small.hooks__rated', i18n.site.rated),
      ]),
      offerVariant(ctrl.opts.offerVariants, hook.variant),
    ]),
  );
}

const isMine = (hook: Hook) => hook.action === 'cancel';
const isStandard = (value: boolean) => (hook: Hook) => isStandardVariant(hook.variant) === value;
const isNotMine = (hook: Hook) => !isMine(hook);

export const render = (ctrl: LobbyController, allHooks: Hook[]) => {
  const mine = allHooks.find(isMine);
  const max = mine ? 13 : 14;
  const hooks = allHooks.slice(0, max);
  const standards = hooks.filter(isNotMine).filter(isStandard(true));
  hookRepo.sort(standards);
  const variants = hooks
    .filter(isNotMine)
    .filter(isStandard(false))
    .slice(0, max - standards.length);
  hookRepo.sort(variants);

  const standardHooks = [...(mine && isStandardVariant(mine.variant) ? [mine] : []), ...standards];
  const variantHooks = [...(mine && !isStandardVariant(mine.variant) ? [mine] : []), ...variants];
  const hasRealTimeKingdom = (ctrl.kingdomOffers ?? []).some(o => o.timeMode === 'realTime');
  const hasVariants = variantHooks.length > 0 || hasRealTimeKingdom;

  const renderedHooks = [
    ...standardHooks.map(hook => renderHook(ctrl, hook)),
    ...(hasVariants ? [variantDivider()] : []),
    ...variantHooks.map(hook => renderHook(ctrl, hook)),
  ];

  return h('table.hooks__list', { hook: variantPreviewHook() }, [
    offerHead(),
    h(
      'tbody',
      {
        class: { stepping: ctrl.stepping },
        hook: bind(
          'click',
          e => {
            const target = e.target as HTMLElement;
            if (target.closest('.mobile-powertip')) {
              // A touchscreen and mouse can share the same primary pointer setting.
              const touch = e.pointerType ? e.pointerType === 'touch' : isTouchDevice();
              if (touch) return;
            }
            const id = target.closest('tr')?.dataset['id'];
            return id ? ctrl.clickHook(id) : undefined;
          },
          ctrl.redraw,
        ),
      },
      renderedHooks,
    ),
    seekBody(ctrl, true),
  ]);
};
