import { h } from 'snabbdom';

import { formatClock } from 'lib/setup/timeControl';
import { activateRow, bind, bindNonPassive, confirm } from 'lib/view';

import type LobbyController from '@/ctrl';
import type { Seek } from '@/interfaces';

import { isStandardVariant, offerHead, offerVariant, tds, variantDivider } from './util';
import { variantPreviewHook } from './variantPreview';

function renderSeek(ctrl: LobbyController, seek: Seek) {
  const klass = seek.action === 'joinSeek' ? 'join' : 'cancel';
  return h(
    'tr.seek.' + klass,
    {
      key: seek.id,
      hook: bindNonPassive('keydown', activateRow),
      attrs: {
        role: 'button',
        tabindex: 0,
        title: seek.action === 'joinSeek' ? i18n.site.joinTheGame : i18n.site.cancel,
        'data-id': seek.id,
      },
    },
    tds([
      h('span.ulpt', { attrs: { 'data-href': `/@/${seek.username}` } }, seek.username),
      seek.rank,
      seek.days ? i18n.site.nbDays(seek.days) : '∞',
      offerVariant(ctrl.opts.offerVariants, seek.variant?.key),
    ]),
  );
}

export default function (ctrl: LobbyController) {
  return h('table.hooks__list', { hook: variantPreviewHook() }, [offerHead(), seekBody(ctrl)]);
}

/** Public three-seat offers share the appropriate lobby table with ordinary games. */
export function seekBody(ctrl: LobbyController, realTime = false) {
  const seeks = realTime ? [] : ctrl.data.seeks;
  const standardRows = seeks
    .filter(s => isStandardVariant(s.variant?.key))
    .map(seek => renderSeek(ctrl, seek));
  const variantSeekRows = seeks
    .filter(s => !isStandardVariant(s.variant?.key))
    .map(seek => renderSeek(ctrl, seek));
  const kingdomRows = (ctrl.kingdomOffers ?? [])
    .filter(o => (o.timeMode === 'realTime') === realTime)
    .map(o => {
      const own = o.creator === ctrl.me?.username.toLowerCase();
      const seated = ctrl.myKingdomOffer(o);
      const title = own ? i18n.site.cancel : seated ? ctrl.opts.waitingToStart : i18n.site.joinTheGame;
      const variant = ctrl.opts.offerVariants?.threeKingdoms;
      const usernames = o.usernames ?? o.users;
      return h(
        'tr.seek.' + (own ? 'cancel' : seated ? 'reserved' : 'join'),
        {
          key: 'kingdom-' + o.id,
          attrs: {
            'data-kingdom': o.id,
            role: !own && !seated ? 'button' : false,
            tabindex: !own && !seated ? 0 : false,
            title,
          },
          hook: bindNonPassive('keydown', activateRow),
        },
        tds([
          h(
            'span',
            usernames.flatMap((name, i) => [
              ...(i ? [', '] : []),
              h('span.ulpt', { attrs: { 'data-href': `/@/${name}` } }, name),
            ]),
          ),
          '',
          o.timeMode === 'realTime'
            ? formatClock(
                `${o.initialSeconds / 60}+${o.incrementSeconds}`,
                o.moveSeconds ? { seconds: o.moveSeconds } : undefined,
              )
            : o.days
              ? i18n.site.nbDays(o.days)
              : i18n.site.unlimited,
          h('span.hooks__variant', { attrs: { 'data-variant-preview': 'threeKingdoms' } }, [
            variant && h('span', { attrs: { 'data-icon': variant.icon, 'aria-hidden': 'true' } }),
            h(
              'span',
              [
                variant?.name ?? i18n.site.threeKingdoms,
                o.botLevel ? `${i18n.threeKingdoms.level} ${o.botLevel}` : `${o.users.length}/3`,
              ].join(' · '),
            ),
            own
              ? h('button.button.button-empty.button-thin', { attrs: { type: 'button' } }, i18n.site.cancel)
              : null,
          ]),
        ]),
      );
    });
  const variantRows = [...variantSeekRows, ...kingdomRows];

  return h(
    'tbody',
    {
      hook: bind('click', async e => {
        const target = e.target as HTMLElement;
        const el = target.closest<HTMLElement>('tr');
        if (
          !el ||
          (!el.dataset['id'] && !el.dataset['kingdom']) ||
          el.classList.contains('reserved') ||
          (el.dataset.kingdom && el.classList.contains('cancel') && !target.closest('button'))
        )
          return;

        if (!ctrl.me) {
          if (await confirm(i18n.site.youNeedAnAccountToDoThat, i18n.site.signUp, i18n.site.cancel))
            location.href = '/signup';
          return;
        }
        if (el.dataset['kingdom']) return ctrl.clickKingdomOffer(el.dataset['kingdom']);
        return ctrl.clickSeek(el.dataset['id']!);
      }),
    },
    realTime
      ? kingdomRows
      : [...standardRows, ...(variantRows.length ? [variantDivider(), ...variantRows] : [])],
  );
}
