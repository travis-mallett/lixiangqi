import { COLORS } from 'chessops';

import { defined, escapeHtml } from 'lib';
import { throttle } from 'lib/async';
import { actionColor, type Simul, setOnGame, isPlayerTurn, playable, plyColor } from 'lib/game';
import { pubsub } from 'lib/pubsub';
import { wsAcceptSnapshot, wsSetActivity, wsSign } from 'lib/socket';
import { domDialog } from 'lib/view';

import type RoundController from './ctrl';
import type { RoundSocketSend, EventsWithoutPayload } from './interfaces';
import { reload as xhrReload } from './xhr';

export interface RoundSocket {
  send: RoundSocketSend;
  handlers: SocketHandlers;
  moreTime(): void;
  outoftime(): void;
  berserk(): void;
  sendLoading(typ: EventsWithoutPayload): void;
  receive(typ: string, data: any): boolean;
  reload(o?: Incoming): void;
  recover(): void;
}

interface Incoming {
  t: string;
  d: any;
}

interface SimulScore {
  id: string;
  gameId: string;
  wins: number;
  draws: number;
  losses: number;
  ongoing: number;
}

export function make(send: RoundSocketSend, ctrl: RoundController): RoundSocket {
  wsSign(ctrl.sign);

  let request = 0;
  let retryTimer: Timeout | undefined;
  let requestedVersionReset = false;
  const finishedSimulGames = new Set<string>();
  const loadSnapshot = (recovering: boolean, versionRetry = false, retryDelay = 1000): void => {
    clearTimeout(retryTimer);
    const current = ++request;
    const retry = () => {
      if (current === request)
        retryTimer = setTimeout(
          () => loadSnapshot(recovering, false, Math.min(retryDelay * 2, 15000)),
          retryDelay,
        );
    };
    xhrReload(ctrl.data).then(data => {
      if (current !== request) return;
      if (wsAcceptSnapshot(data.player.version)) {
        requestedVersionReset = false;
        wsSetActivity(data.presence, data.presenceGroup);
        ctrl.reload(data, recovering);
      } else if (!versionRetry) loadSnapshot(recovering, true, retryDelay);
      else if (ctrl.toSubmit || ctrl.transientMove?.current !== undefined) {
        // A restarted actor can have a lower cursor. A snapshot extending the
        // board we played from (or finishing the game) settles our old preview.
        const prior = ctrl.data.steps.length - 1;
        const advanced =
          data.steps.length > prior + 1 && data.steps[prior]?.fen === ctrl.data.steps[prior].fen;
        if (advanced || !playable(data)) {
          ctrl.reload(data, true);
          queueMicrotask(() => site.reload());
        } else if (!requestedVersionReset) {
          // Let the native pending-move prompt offer a fresh document once.
          // Cancelling keeps the socket, move, and manual navigation available.
          requestedVersionReset = true;
          location.reload();
        }
      } else site.reload();
    }, retry);
  };

  const reload = (o?: Incoming): void => {
    if (o?.t) {
      ctrl.setLoading(false);
      handlers[o.t]!(o.d);
    } else loadSnapshot(false);
  };

  const handlers: SocketHandlers = {
    takebackOffers(o: { white?: boolean; black?: boolean }) {
      ctrl.data.player.proposingTakeback = o[ctrl.data.player.color];
      const fromOp = (ctrl.data.opponent.proposingTakeback = o[ctrl.data.opponent.color]);
      if (fromOp) ctrl.opponentRequest('takeback', i18n.site.yourOpponentProposesATakeback);
      ctrl.redraw();
    },
    move: ctrl.apiMove,
    drop: ctrl.apiMove,
    reload,
    redirect: ctrl.setRedirecting,
    clockInc(o: { color: Color; time: number }) {
      if (ctrl.clock) {
        ctrl.clock.addTime(o.color, o.time);
        ctrl.updateClockInput();
        ctrl.redraw();
      }
    },
    cclock(o: { white: number; black: number }) {
      if (ctrl.corresClock) {
        ctrl.data.correspondence!.white = o.white;
        ctrl.data.correspondence!.black = o.black;
        ctrl.corresClock.update(o.white, o.black);
        ctrl.redraw();
      }
    },
    crowd(o: { white: boolean; black: boolean }) {
      COLORS.forEach(c => {
        if (defined(o[c])) setOnGame(ctrl.data, c, o[c]);
      });
      ctrl.redraw();
    },
    endData: ctrl.endWithData,
    rematchOffer(by: Color) {
      ctrl.data.player.offeringRematch = by === ctrl.data.player.color;
      if ((ctrl.data.opponent.offeringRematch = by === ctrl.data.opponent.color))
        ctrl.opponentRequest('rematch', i18n.site.yourOpponentWantsToPlayANewGameWithYou);
      ctrl.redraw();
    },
    rematchTaken(nextId: string) {
      ctrl.data.game.rematch = nextId;
      if (!ctrl.data.player.spectator) ctrl.setLoading(true);
      else ctrl.redraw();
    },
    drawOffer(by?: Color) {
      if (ctrl.isPlaying()) {
        ctrl.data.player.offeringDraw = by === ctrl.data.player.color;
        const fromOp = (ctrl.data.opponent.offeringDraw = by === ctrl.data.opponent.color);
        if (fromOp) ctrl.opponentRequest('draw', i18n.site.yourOpponentOffersADraw);
      }
      if (by) {
        let ply = ctrl.lastPly();
        if (by === plyColor(ply)) ply++;
        ctrl.data.game.drawOffers = (ctrl.data.game.drawOffers || []).concat([ply]);
      }
      ctrl.redraw();
    },
    berserk(color: Color) {
      ctrl.setBerserk(color);
    },
    gone: ctrl.setGone,
    goneIn: ctrl.setGone,
    checkCount(e: { white: number; black: number }) {
      ctrl.data.player.checks = ctrl.data.player.color === 'white' ? e.white : e.black;
      ctrl.data.opponent.checks = ctrl.data.opponent.color === 'white' ? e.white : e.black;
      ctrl.redraw();
    },
    simulPlayerMove(gameId: string) {
      if (
        ctrl.opts.userId &&
        ctrl.data.simul &&
        ctrl.opts.userId === ctrl.data.simul.hostId &&
        gameId !== ctrl.data.game.id &&
        ctrl.data.simul.nbPlaying > 0 &&
        !finishedSimulGames.has(gameId) &&
        ctrl.moveOn.get() &&
        !isPlayerTurn(ctrl.data)
      ) {
        ctrl.setRedirecting();
        site.sound.play('move');
        location.href = '/' + gameId;
      }
    },
    simulScore(score: SimulScore) {
      if (ctrl.data.simul?.id !== score.id || ctrl.opts.userId !== ctrl.data.simul.hostId) return;
      ctrl.data.simul.nbPlaying = score.ongoing;
      finishedSimulGames.add(score.gameId);
      $('.round__now-playing .now-playing a').each((_, link) => {
        const id = link.getAttribute('href')?.split('/')[1];
        if (id && (id.length === 8 || id.length === 12) && id.slice(0, 8) === score.gameId) $(link).remove();
      });
      const $header = $('.round__now-playing .simul');
      $header.find('.win').text(`${score.wins} W`);
      $header.find('.draw').text(`${score.draws} D`);
      $header.find('.loss').text(`${score.losses} L`);
      $header.find('.ongoing').text(`${score.ongoing}`);
    },
    simulEnd(simul: Simul) {
      if (ctrl.data.simul?.id === simul.id) ctrl.data.simul.nbPlaying = 0;
      domDialog({
        easyClose: 'clickOutside',
        htmlText:
          `<div><p>${escapeHtml(i18n.site.roundSimulComplete)}</p><br /><br />` +
          `<a class="button" href="/simul/${simul.id}">${escapeHtml(i18n.site.roundBackToSimul(simul.name))}</a></div>`,
      });
    },
  };

  pubsub.on('ab.rep', n => send('rep', { n }));

  return {
    send,
    handlers,
    moreTime: throttle(300, () => send('moretime')),
    outoftime: () => send('flag', ctrl.data.correspondence ? actionColor(ctrl.data) : ctrl.data.game.player),
    berserk: throttle(200, () => send('berserk', undefined, { ackable: true })),
    sendLoading(typ: EventsWithoutPayload) {
      ctrl.setLoading(true, 1500, typ === 'resign' ? () => reload() : undefined);
      send(typ);
    },
    receive(typ: string, data: any): boolean {
      const handler = handlers[typ];
      if (handler) {
        handler(data);
        return true;
      }
      return false;
    },
    reload,
    recover: () => loadSnapshot(true),
  };
}
