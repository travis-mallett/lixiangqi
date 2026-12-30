import type { Bootstrap as KingdomBootstrap } from 'threeKingdoms';

import { myUserId } from 'lib';
import { throttlePromise } from 'lib/async';
import standaloneChat from 'lib/chat/standalone';
import { finished, type TourPlayer } from 'lib/game';
import { setClockWidget } from 'lib/game/clock/clockWidget';
import { pubsub } from 'lib/pubsub';
import { wsConnect, wsDestroy, wsSetActivity } from 'lib/socket';
import { storage } from 'lib/storage';
import { alert } from 'lib/view';
import { destroyMiniBoards } from 'lib/view/miniBoard';
import { text as xhrText } from 'lib/xhr';

import RoundController from './ctrl';
import type { RoundData, RoundOpts } from './interfaces';
import { tourStandingCtrl, type TourStandingCtrl } from './tourStanding';
import { main as view } from './view/main';
import { mountPlayGuideSideCard } from './view/playGuide';
import { mountRoom } from './view/room';

export async function initModule(
  opts: RoundOpts | KingdomBootstrap,
): Promise<RoundController | { destroy(): void }> {
  if ('mode' in opts) {
    const { initThreeKingdoms } = await import('./variants/threeKingdoms');
    return initThreeKingdoms(opts);
  }
  wsSetActivity(opts.data.presence, opts.data.presenceGroup);
  return opts.data.local ? app(opts) : boot(opts, app);
}

async function app(opts: RoundOpts): Promise<RoundController> {
  let redrawImpl = () => {};
  const redraw = () => redrawImpl();
  const ctrl = new RoundController(opts, redraw);
  const element = (opts.element ?? document.querySelector('.round__app')) as HTMLElement;
  const room = mountRoom(
    element,
    () => view(ctrl),
    () => ctrl.autoScroll(),
  );
  const sidePlayGuide = mountPlayGuideSideCard(ctrl);
  redrawImpl = () => {
    room.redraw();
    sidePlayGuide.redraw();
  };
  window.addEventListener(
    'pagehide',
    () => {
      sidePlayGuide.destroy();
      ctrl.playGuide?.destroy();
      room.destroy();
    },
    { once: true },
  );

  return ctrl;
}

async function boot(
  opts: RoundOpts,
  roundMain: (opts: RoundOpts) => Promise<RoundController>,
): Promise<RoundController> {
  const { data, chat } = opts;

  if (data.tournament) document.body.dataset.tournamentId = data.tournament.id;
  const socketUrl = data.player.spectator
    ? `/watch/${data.game.id}/${data.player.color}/v6`
    : `/play/${data.game.id}${data.player.id}/v6`;

  opts.onEnd = () => {
    wsSetActivity();
    xhrText(`${data.tv ? '/tv' : ''}/${data.game.id}/${data.player.color}/sides`).then(html => {
      const $html = $(html),
        $meta = $html.find('.game__meta');
      $meta.length && $('.game__meta').replaceWith($meta);
      $('.crosstable').replaceWith($html.find('.crosstable'));
      startTournamentClock();
      pubsub.emit('content-loaded');
    });
  };
  const switcher =
    !data.player.spectator && !data.simul ? document.querySelector<HTMLElement>('.round__now-playing') : null;
  const refreshOthers = throttlePromise(async () => {
    const list = switcher?.querySelector<HTMLElement>('.now-playing');
    if (!switcher || !list) return;
    const html = await xhrText('/round-others/' + data.game.id);
    const selected = list.querySelector<HTMLAnchorElement>('a:focus')?.href;
    destroyMiniBoards(list);
    list.innerHTML = html;
    switcher.hidden = !list.childElementCount;
    pubsub.emit('content-loaded', list);
    if (selected)
      Array.from(list.querySelectorAll('a'))
        .find(a => a.href === selected)
        ?.focus({ preventScroll: true });
  });
  const resume = () => {
    if (switcher) void refreshOthers();
    if (ctrl.analysisActive || ctrl.analysisLoading) ctrl.syncForecasts();
  };
  opts.socketSend = wsConnect(socketUrl, data.player.version, {
    params: { userTv: data.userTv?.id },
    onReconnect: () => {
      ctrl.socket.recover();
      if (switcher) void refreshOthers();
    },
    receive(t: string, d: any) {
      ctrl.socket.receive(t, d);
    },
    events: {
      reload_now_playing(gameId: string) {
        if (switcher && gameId !== data.game.id) void refreshOthers();
      },
      forecastChanged(change: { id: string; version: number }) {
        if (change.id === data.game.id) ctrl.syncForecasts(change.version);
      },
      tvSelect({ channel, player }: TVOptions) {
        if (data.tv?.channel === channel) site.reload();
        else
          $(`.tv-channel.${channel} .champion`).text(
            player ? [player.title, player.name, player.rank].filter(x => x).join(' ') : '—',
          );
      },
      tourStanding(s: TourPlayer[]) {
        const chatInstance = chat?.plugin && chat?.instance;
        if (chatInstance) {
          (chat.plugin as TourStandingCtrl).set(s);
          chatInstance.redraw();
        }
      },
    },
  }).send;

  const startTournamentClock = () => {
    if (data.tournament)
      $('.game__tournament .clock').each(function (this: HTMLElement) {
        setClockWidget(this, {
          time: parseFloat(this.dataset.time!),
        });
      });
  };

  const getPresetGroup = (d: RoundData) => {
    if (d.player.spectator) return undefined;
    if (finished(d)) return 'end';
    if (d.steps.length < 6) return 'start';
    return undefined;
  };

  const ctrl = await roundMain(opts);
  if (!data.player.spectator && data.player.user) window.addEventListener('focus', resume);

  if (chat) {
    if (data.tournament?.top) {
      chat.plugin = tourStandingCtrl(data.tournament.top, data.tournament.team, i18n.site.standings);
    } else if (!data.simul && !data.swiss) {
      chat.preset = getPresetGroup(data);
      chat.enhance = { plies: true };
    }
    if (chat.noteId && (chat.noteAge || 0) < 10) chat.noteText = '';
    chat.instance = standaloneChat(chat);
    window.addEventListener('pagehide', () => chat.instance?.destroy(), { once: true });
    if (!data.tournament && !data.simul && !data.swiss) {
      opts.onChange = (d: RoundData) => chat.instance!.preset.setGroup(getPresetGroup(d));
      if (myUserId())
        chat.instance.listenToIncoming(line => {
          if (
            line.u === 'lichess' &&
            (startsWithPrefix(line.t, 'warning') || startsWithPrefix(line.t, 'reminder'))
          )
            alert(line.t);
        });
    }
  }

  startTournamentClock();
  $('#round-toggle-autoswitch')
    .on('change', ctrl.moveOn.toggle)
    .prop('checked', ctrl.moveOn.get())
    .on('click', 'a', () => {
      site.unload.expected = true;
      return true;
    });

  if (location.pathname.lastIndexOf('/round-next/', 0) === 0) {
    history.replaceState(null, '', '/' + data.game.id);
  }

  $('#zentog').on('click', () => pubsub.emit('zen'));
  storage.make('reload-round-tabs').listen(site.reload);

  if (!data.player.spectator && location.hostname !== (document as any)['Location'.toLowerCase()].hostname) {
    alert(i18n.site.roundUnavailableThroughProxy(location.hostname));
    wsDestroy();
  }
  return ctrl;
}

const startsWithPrefix = (t: string, prefix: string) =>
  t.toLowerCase().startsWith(`${prefix}, ${myUserId()}`);

type TVOptions = {
  channel: string;
  gameId: string;
  color: Color;
  player?: { title?: string; name: string; rank?: string };
};
