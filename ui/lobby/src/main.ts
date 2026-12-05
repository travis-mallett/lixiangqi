import { init, toVNode, classModule, attributesModule, eventListenersModule, propsModule } from 'snabbdom';

import { domDialog, type Dialog } from 'lib/view';

import makeCtrl from './ctrl';
import type { LobbyOpts } from './interfaces';
import { fitLeaderboards } from './leaderboard';
import { makeCarousel } from './view/carousel';
import { occupancy } from './view/occupancy';
import siteCountersView from './view/siteCounters';
import tableView from './view/table';
import variantMenu, { playVariant, ratedVariantDisabled } from './view/variantMenu';

export const patch = init([classModule, attributesModule, propsModule, eventListenersModule]);

export default function main(opts: LobbyOpts) {
  makeCarousel({ selector: '.lobby__blog', itemWidth: 192, pauseFor: 10 });
  fitLeaderboards();
  const ctrl = new makeCtrl(opts, redraw);

  let tableVNode = patch(toVNode(opts.tableElement), tableView(ctrl));
  const centerRailElement = opts.tableElement.closest('.lobby__center-rail');
  syncBotMapLayout();

  const siteCountersElement = document.querySelector('.lobby__site-counters') as HTMLElement;
  siteCountersElement.innerHTML = '';
  let siteCountersVNode = patch(siteCountersElement, siteCountersView(ctrl));

  const variantMenus = (['jieqi', 'banqi', 'minixiangqi'] as const).map(variant => {
    let vnode: ReturnType<typeof variantMenu> | undefined;
    let dialog: Dialog | undefined;
    let opening = false;
    let afterClose: (() => void) | undefined;
    const navigate = (action: () => void) => {
      afterClose = action;
      dialog?.close();
    };
    const trigger = document.querySelector<HTMLAnchorElement>(
      `.lobby__variant-name[data-variant="${variant}"]`,
    );
    const row = trigger?.closest('.lobby__variant-row');
    const rated = row?.querySelector<HTMLButtonElement>('[data-action="rated"]');
    for (const action of ['rated', 'ai', 'friend'] as const) {
      const button = row?.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
      if (button) {
        button.disabled = action === 'rated' && ratedVariantDisabled(ctrl, variant);
        button.addEventListener('click', () => playVariant(ctrl, variant, action));
      }
    }
    let counter = trigger
      ? patch(trigger.appendChild(document.createElement('span')), occupancy(ctrl.poolCount(variant)))
      : undefined;
    const open = () => {
      if (opening || dialog) return;
      opening = true;
      vnode = patch(document.createElement('div'), variantMenu(ctrl, variant, navigate));
      void domDialog({
        class: 'lobby__variant-menu-dialog',
        append: [{ node: vnode.elm as HTMLElement }],
        attrs: { dialog: { 'aria-labelledby': 'variant-menu-title' } },
        modal: true,
        easyClose: 'clickOutside',
        onClose: () => {
          vnode = undefined;
          dialog = undefined;
          trigger?.focus();
          const action = afterClose;
          afterClose = undefined;
          if (action) requestAnimationFrame(action);
        },
      }).then(created => {
        opening = false;
        dialog = created;
        void created.show();
      });
    };
    trigger?.setAttribute('aria-haspopup', 'dialog');
    trigger?.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      open();
    });
    if (new URLSearchParams(location.search).get('variant') === variant && !location.hash) open();
    return () => {
      if (rated) {
        rated.disabled = ratedVariantDisabled(ctrl, variant);
        const active = ctrl.isPoolSeeking(ctrl.variantPool(variant).id);
        rated.classList.toggle('rated-seeking', active);
        rated.setAttribute('aria-pressed', String(active));
        rated.title = active ? i18n.site.cancel : i18n.site.rated;
      }
      if (counter) counter = patch(counter, occupancy(ctrl.poolCount(variant)));
      if (vnode) vnode = patch(vnode, variantMenu(ctrl, variant, navigate));
    };
  });

  function redraw() {
    variantMenus.forEach(redrawMenu => redrawMenu());
    tableVNode = patch(tableVNode, tableView(ctrl));
    siteCountersVNode = patch(siteCountersVNode, siteCountersView(ctrl));
    syncBotMapLayout();
  }

  function syncBotMapLayout() {
    centerRailElement?.classList.toggle('lobby__center-rail--bot-map', ctrl.botMapOpen);
  }
  return ctrl;
}
