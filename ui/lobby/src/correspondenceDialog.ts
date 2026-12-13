import { escapeHtml } from 'lib';
import { pubsub } from 'lib/pubsub';
import { domDialog, getBoard, initMiniBoard } from 'lib/view';

import type { KingdomsPlaying, NowPlaying } from './interfaces';
import { isStandardVariant } from './view/util';

export default async function confirmParallelCorrespondence(
  game: NowPlaying | KingdomsPlaying,
  opponent: string,
): Promise<boolean> {
  const kingdom = 'position' in game;
  const variant = kingdom
    ? i18n.site.threeKingdoms
    : isStandardVariant(game.variant.key)
      ? i18n.site.xiangqi
      : game.variant.name;
  const href = kingdom ? `/three-kingdoms/game/${game.gameId}` : `/${game.fullId}`;
  const preview = kingdom
    ? $html`<div data-three-kingdoms-position="${escapeHtml(game.position)}"></div>`
    : $html`<div class="mini-board cg-wrap is2d xiangqi9x10"
        data-state="${escapeHtml(`${game.fen},${game.orientation ?? game.color},${game.lastMove}`)}"></div>`;
  const decision = await domDialog({
    class: 'lobby__correspondence-dialog',
    modal: true,
    show: true,
    focus: 'a',
    attrs: { dialog: { 'aria-labelledby': 'parallel-correspondence-message' } },
    htmlText: $html`
      <p id="parallel-correspondence-message">${escapeHtml(i18n.site.parallelCorrespondenceGame(variant, opponent))}</p>
      <div class="lobby__correspondence-dialog-board">${preview}</div>
      <div class="lobby__correspondence-dialog-actions">
        <button type="button" class="button button-empty start-new">${i18n.site.startNewGame}</button>
        <a class="button" href="${escapeHtml(href)}">${i18n.site.goToExistingGame}</a>
      </div>`,
    actions: { selector: '.start-new', result: 'start' },
    onShow: ({ view }) => {
      if (kingdom)
        void site.asset.loadEsm('threeKingdoms.mini').then(() => {
          if (view.isConnected) pubsub.emit('content-loaded', view);
        });
      else initMiniBoard(view.querySelector<HTMLElement>('.mini-board')!);
    },
    onClose: ({ view }) => {
      const board = view.querySelector<HTMLElement>('.mini-board');
      if (board) getBoard(board)?.destroy();
    },
  });
  return decision.returnValue === 'start';
}
