import { pubsub } from 'lib/pubsub';
import { wsConnect } from 'lib/socket';
import { destroyMiniBoards } from 'lib/view/miniBoard';
import * as xhr from 'lib/xhr';

import { applyCounterSnapshot } from './counterSnapshot';
import { initGlobalChat } from './globalChat';
import type { LobbyOpts } from './interfaces';
import main from './main';
import { initVariantTv } from './variantTv';

export function initModule(opts: LobbyOpts) {
  initVariantTv();
  initGlobalChat();
  opts.tableElement = document.querySelector('.lobby__table') as HTMLElement;
  opts.socketSend = wsConnect('/lobby/socket/v5', false, {
    options: { reloadOnResume: true },
    receive: (t: string, d: any) => lobbyCtrl.socket.receive(t, d),
    events: {
      counters(snapshot: any) {
        applyCounterSnapshot(lobbyCtrl.data, snapshot);
        lobbyCtrl.redraw();
      },
      reload_timeline() {
        xhr.text('/timeline').then(html => {
          $('.timeline')
            .html(html)
            .each((_, el) => pubsub.emit('content-loaded', el));
        });
      },
      featured(o: { html: string }) {
        $('.lobby__tv__game')
          .each((_, el) => destroyMiniBoards(el))
          .html(o.html)
          .each((_, el) => pubsub.emit('content-loaded', el));
      },
      redirect(e: RedirectTo) {
        lobbyCtrl.setRedirecting();
        lobbyCtrl.leavePool();
        site.redirect(e, true);
        return true;
      },
      fen(e: any) {
        lobbyCtrl.gameActivity(e.id);
      },
    },
  }).send;
  pubsub.after('socket.hasConnected').then(() => {
    const gameId = new URLSearchParams(location.search).get('hook_like');
    if (!gameId || !/^[\w-]{8}$/.test(gameId)) return;
    xhr.text(`/setup/hook/${site.sri}/like/${gameId}`, { method: 'post' });
    lobbyCtrl.setTab('real_time');
    history.replaceState(null, '', '/');
  });

  const lobbyCtrl = main(opts);
  pubsub.emit('content-loaded');
}
