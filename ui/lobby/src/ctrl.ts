import { throttlePromise } from 'lib/async';
import { pubsub } from 'lib/pubsub';
import { colors, type ColorChoice } from 'lib/setup/color';
import { wsSetActivity } from 'lib/socket';
import { storage, type LichessStorage } from 'lib/storage';

import confirmParallelCorrespondence from './correspondenceDialog';
import * as hookRepo from './hookRepo';
import type {
  KingdomOffer,
  LobbyOpts,
  LobbyData,
  Tab,
  Hook,
  Pool,
  PoolMember,
  GameType,
  ForceSetupOptions,
  LobbyMe,
  SetupVariant,
} from './interfaces';
import RatedOffer from './ratedOffer';
import * as seekRepo from './seekRepo';
import SetupController from './setupCtrl';
import LobbySocket from './socket';
import variantConfirm from './variant';
import * as xhr from './xhr';

export default class LobbyController {
  data: LobbyData;
  kingdomOffers: KingdomOffer[] = [];
  myKingdomOffer = (offer: KingdomOffer) => offer.users.includes(this.me?.username.toLowerCase() ?? '');
  showKingdomOffer = (offer: KingdomOffer) => {
    this.kingdomOffers = [offer, ...this.kingdomOffers.filter(o => o.id !== offer.id)];
    this.tab = offer.timeMode === 'realTime' ? 'real_time' : 'seeks';
    this.redraw();
    void this.fetchSeeks();
  };

  clickKingdomOffer = async (id: string) => {
    const current = this.kingdomOffers.find(o => o.id === id);
    if (!current) return;
    try {
      if (current.creator === this.me?.username.toLowerCase()) {
        const result = await xhr.cancelKingdomOffer(id);
        if (result.status === 'started') return site.redirect('/three-kingdoms/game/' + id);
        this.kingdomOffers = this.kingdomOffers.filter(o => o.id !== id);
        this.redraw();
        void this.fetchSeeks();
      } else if (!this.myKingdomOffer(current)) {
        if (
          this.me &&
          current.timeMode !== 'realTime' &&
          !(await this.confirmCorrespondence(async () => {
            const { existing } = await xhr.kingdomOfferPreview(id);
            return (
              !existing || confirmParallelCorrespondence(existing, current.usernames?.[0] ?? current.creator)
            );
          }))
        )
          return;
        const offer = await xhr.joinKingdomOffer(id);
        if (offer.status === 'started') site.redirect('/three-kingdoms/game/' + id);
        else if (offer.status === 'pending') this.showKingdomOffer(offer);
        else throw new Error(offer.status);
      }
    } catch {
      site.announce({ msg: i18n.threeKingdoms.challengeUnavailable });
      void this.fetchSeeks();
    }
  };
  playban: any;
  me?: LobbyMe;
  socket: LobbySocket;
  tab: Tab = 'pools';
  stepHooks: Hook[] = [];
  stepping = false;
  redirecting = false;
  poolMember?: PoolMember;
  seekingPoolId?: string;
  pools: Pool[];
  homePools: Pool[];
  setupCtrl: SetupController;
  ratedOffer: RatedOffer;
  botMapOpen = false;
  variantPool = (variant: string): Pool => this.homePools.find(p => p.rankTrack === variant)!;

  openBotMap = () => {
    this.leavePool();
    this.botMapOpen = true;
    if (this.me) {
      this.setupCtrl.aiStats = undefined;
      void this.setupCtrl.loadAiStats();
    }
  };

  private anonPoolRequest?: { id: string; cancelled: boolean };

  private readonly poolInStorage: LichessStorage;
  private flushHooksTimeout?: number;
  private seekRequest = 0;
  private checkingCorrespondence = false;
  private reconnecting = false;
  private readonly alreadyWatching: string[] = [];
  private readonly kingdomsWatching = new Map<string, EventSource>();

  constructor(
    readonly opts: LobbyOpts,
    readonly redraw: () => void,
  ) {
    this.data = {
      ...opts.data,
      hooks: [],
      seeks: [],
      poolCounts: opts.data.poolCounts ?? {},
    };
    this.me = opts.data.me;
    this.pools = opts.pools;
    this.homePools = opts.homePools;
    this.playban = opts.playban;
    this.setupCtrl = new SetupController(this);
    hookRepo.initAll(this);
    seekRepo.initAll(this);
    this.syncPresence();
    this.socket = new LobbySocket(opts.socketSend, this);
    this.ratedOffer = new RatedOffer(
      xhr.createRatedOffer,
      xhr.cancelRatedOffer,
      () => {
        this.syncPresence();
        this.redraw();
      },
      () => site.announce({ msg: i18n.site.ratedOfferFailed }),
    );

    const locationHash = location.hash.replace('#', '');
    const openCorrespondence = () => {
      if (location.hash === '#home-tab-seeks') {
        this.tab = 'seeks';
        void this.fetchSeeks();
      }
    };
    openCorrespondence();
    window.addEventListener('hashchange', () => {
      openCorrespondence();
      this.joinPoolFromLocationHash();
    });
    if (['ai', 'friend', 'hook'].includes(locationHash)) {
      const forceOptions: ForceSetupOptions = {};
      const urlParams = new URLSearchParams(location.search);
      const friendUser = urlParams.get('user') ?? undefined;
      const variant = urlParams.get('variant');

      if (variant) forceOptions.variant = variant as SetupVariant;

      if (locationHash !== 'hook' && urlParams.get('fen')) {
        forceOptions.fen = urlParams.get('fen')!;
        forceOptions.variant = 'fromPosition';
      }

      let timeMode = urlParams.get('time');
      const days = urlParams.get('days');
      const minutesPerSide = urlParams.get('minutesPerSide');
      const increment = urlParams.get('increment');
      const moveTime = urlParams.get('moveTime');

      if (!timeMode) {
        if (days) timeMode = 'correspondence';
        else if (minutesPerSide || increment) timeMode = 'realTime';
      }

      if (timeMode === 'correspondence') {
        forceOptions.timeMode = 'correspondence';
        if (days) forceOptions.days = parseInt(days);
        if (locationHash === 'hook') this.tab = 'seeks';
      } else if (timeMode === 'realTime') {
        forceOptions.timeMode = 'realTime';
        if (minutesPerSide) forceOptions.time = parseFloat(minutesPerSide);
        if (increment) forceOptions.increment = parseInt(increment);
        forceOptions.moveTime = undefined;
        if (moveTime) {
          const seconds = parseInt(moveTime);
          const firstMoves = parseInt(urlParams.get('moveTimeFirstMoves') || '');
          const firstSeconds = parseInt(urlParams.get('moveTimeFirstSeconds') || '');
          if (seconds >= 1 && seconds <= 300) {
            forceOptions.moveTime = { seconds };
            if (firstMoves >= 1 && firstMoves <= 20 && firstSeconds >= 1 && firstSeconds <= 300)
              forceOptions.moveTime.first = { moves: firstMoves, seconds: firstSeconds };
          }
        }
        if (locationHash === 'hook') this.tab = 'real_time';
      } else if (timeMode === 'unlimited') {
        if (locationHash === 'hook') this.tab = 'seeks';
        forceOptions.timeMode = 'unlimited';
      }

      const color = urlParams.get('color');
      if (color && colors.some(c => c === color)) {
        forceOptions.color = color as ColorChoice;
      }

      queueMicrotask(() => {
        this.setupCtrl.openModal(locationHash as Exclude<GameType, 'local'>, forceOptions, friendUser);
        if (locationHash === 'friend' && urlParams.get('gameMode') === 'rated') this.setupCtrl.setRated(true);
        redraw();
      });
      history.replaceState(null, '', '/');
    }

    this.poolInStorage = storage.make('lobby.pool-in');
    this.poolInStorage.listen(_ => {
      // when another tab joins a pool
      this.leavePool();
      redraw();
    });
    this.flushHooksSchedule();

    this.startWatching();
    window.addEventListener(
      'pagehide',
      () => {
        for (const source of this.kingdomsWatching.values()) source.close();
        this.kingdomsWatching.clear();
        this.leavePool();
      },
      { once: true },
    );

    if (this.playban) {
      if (this.playban.remainingSeconds < 86400)
        setTimeout(site.reload, this.playban.remainingSeconds * 1000);
    } else {
      setInterval(() => {
        if (this.poolMember) this.poolIn();
        else if (this.tab === 'real_time' && !this.data.hooks.length) this.socket.realTimeIn();
      }, 10 * 1000);
      this.joinPoolFromLocationHash();
    }

    if (this.me) window.addEventListener('focus', () => void this.refreshPlaying());
    pubsub.on('socket.open', () => {
      if (this.me && this.reconnecting) void this.refreshPlaying();
      this.reconnecting = false;
      if (this.tab === 'pools' && this.poolMember) this.poolIn();
      this.awake();
    });
    pubsub.on('socket.close', () => {
      this.reconnecting = true;
      this.alreadyWatching.length = 0;
      this.ratedOffer.cancel();
      ++this.seekRequest;
      this.data.hooks = [];
      this.stepHooks = [];
      this.data.seeks = [];
      this.redraw();
    });

    window.addEventListener('beforeunload', () => this.leavePool());
  }

  openSetupFromLobby = (gameType: Exclude<GameType, 'local'>, options?: ForceSetupOptions) => {
    this.setupCtrl.openModal(gameType, options);
    this.redraw();
  };

  poolCount = (id: string): number => this.data.poolCounts[id] ?? 0;
  syncPresence = () => {
    const ownHook = this.data.hooks.find(hook => hook.action === 'cancel');
    const ownHookPool = ownHook && this.homePools.some(pool => pool.id === this.poolIdForHook(ownHook));
    const ownSeek = this.data.seeks.some(seek => seek.action === 'cancelSeek');
    const poolId = this.ratedOffer?.current?.pool.id ?? this.poolMember?.id ?? this.seekingPoolId;
    const activity = poolId
      ? poolId
      : ownHook
        ? ownHookPool
          ? this.poolIdForHook(ownHook)
          : 'lobby'
        : ownSeek
          ? 'lobby'
          : undefined;
    const activityPool = activity ? this.homePools.find(pool => pool.id === activity) : undefined;
    wsSetActivity(
      activity,
      activity &&
        (!activityPool?.rankTrack || activityPool.rankTrack === 'xiangqi') &&
        activityPool?.lim !== 15
        ? 'other'
        : undefined,
    );
  };
  isPoolSeeking = (id: string): boolean =>
    this.ratedOffer.current?.pool.id === id || this.poolMember?.id === id || this.seekingPoolId === id;
  hasPoolSeeking = (): boolean => !!this.ratedOffer.current || !!this.poolMember || !!this.seekingPoolId;

  toggleRatedOffer = (pool: Pool) => {
    if (this.redirecting) return;
    if (!this.me) return site.redirect(`/login?referrer=${encodeURIComponent('/#pool/' + pool.id)}`);
    if (
      !this.isPoolSeeking(pool.id) &&
      (this.hasPoolSeeking() ||
        this.playban ||
        this.me.isBot ||
        this.hasOngoingRealTimeGame(true) ||
        this.opts.hasUnreadLichessMessage)
    )
      return;
    this.poolInStorage.fire();
    void this.ratedOffer.toggle(pool);
  };

  private doFlushHooks() {
    this.stepHooks = this.data.hooks.slice(0);
    if (this.tab === 'real_time') this.redraw();
  }

  flushHooks = (now: boolean) => {
    if (this.flushHooksTimeout) clearTimeout(this.flushHooksTimeout);
    if (now) this.doFlushHooks();
    else {
      this.stepping = true;
      if (this.tab === 'real_time') this.redraw();
      setTimeout(() => {
        this.stepping = false;
        this.doFlushHooks();
      }, 500);
    }
    this.flushHooksTimeout = this.flushHooksSchedule();
  };

  private readonly flushHooksSchedule = () => setTimeout(this.flushHooks, 8000);

  setTab = (tab: Tab) => {
    if (tab !== this.tab) {
      if (tab !== 'seeks' && location.hash === '#home-tab-seeks')
        history.replaceState(null, '', location.pathname + location.search);
      this.tab = tab;
      if (tab === 'real_time') this.flushHooks(true);
      if (tab === 'seeks') void this.fetchSeeks();
      this.redraw();
    }
  };

  clickHook = async (id: string) => {
    const hook = hookRepo.find(this, id);
    if (!hook || hook.disabled || this.stepping || this.redirecting) return;
    if (hook.action === 'cancel' || (await variantConfirm(hook.variant)))
      this.socket.send(hook.action, hook.id);
  };

  clickSeek = async (id: string) => {
    const seek = seekRepo.find(this, id);
    if (!seek || this.redirecting) return;
    if (seek.action === 'cancelSeek') this.socket.send(seek.action, seek.id);
    else if (
      await this.confirmCorrespondence(async () => {
        if (this.me) {
          const { existing } = await xhr.seekPreview(id);
          if (existing && !(await confirmParallelCorrespondence(existing, seek.username))) return false;
        }
        return variantConfirm(seek.variant?.key);
      })
    )
      this.socket.send(seek.action, seek.id);
  };

  private async confirmCorrespondence(confirm: () => Promise<boolean>): Promise<boolean> {
    if (this.checkingCorrespondence || this.redirecting) return false;
    this.checkingCorrespondence = true;
    try {
      return (await confirm()) && !this.redirecting;
    } catch {
      site.announce({ msg: i18n.site.correspondenceOfferUnavailable });
      void this.fetchSeeks();
      return false;
    } finally {
      this.checkingCorrespondence = false;
    }
  }

  fetchSeeks = async () => {
    const request = ++this.seekRequest;
    const [seeks, kingdoms] = await Promise.all([
      xhr.seeks().catch(() => undefined),
      xhr.kingdomOffers().catch(() => undefined),
    ]);
    if (request !== this.seekRequest) return;
    if (kingdoms) {
      const seatFilled = this.kingdomOffers.some(
        o => this.myKingdomOffer(o) && !kingdoms.some(next => next.id === o.id),
      );
      this.kingdomOffers = kingdoms;
      if (seatFilled) void this.refreshPlaying();
    }
    if (seeks) {
      this.data.seeks = seeks;
      seekRepo.initAll(this);
    }
    this.syncPresence();
    this.redraw();
  };

  clickPool = async (id: string) => {
    if (!this.me) {
      if (this.seekingPoolId === id) {
        if (this.anonPoolRequest?.id === id) this.anonPoolRequest.cancelled = true;
        const ownHook = this.data.hooks.find(hook => hook.action === 'cancel');
        if (ownHook) this.socket.send('cancel', ownHook.id);
        this.seekingPoolId = undefined;
        this.syncPresence();
        this.redraw();
        return;
      }
      const pool = [...this.pools, ...this.homePools].find(p => p.id === id);
      if (!pool) return;
      const ownHook = this.data.hooks.find(hook => hook.action === 'cancel');
      if (ownHook) this.socket.send('cancel', ownHook.id);
      const request = { id, cancelled: false };
      this.anonPoolRequest = request;
      this.seekingPoolId = id;
      this.syncPresence();
      this.setTab('real_time');
      this.redraw();
      try {
        await xhr.anonPoolSeek(pool);
        if (request.cancelled) this.socket.send('cancel', id);
      } catch (_) {
        if (this.anonPoolRequest === request) {
          this.seekingPoolId = undefined;
          this.syncPresence();
          this.redraw();
        }
      } finally {
        if (this.anonPoolRequest === request) this.anonPoolRequest = undefined;
      }
    } else if (this.poolMember?.id === id) this.leavePool();
    else this.enterPool({ id });
    this.redraw();
  };

  onOwnHookAdded = (hook: Hook) => {
    if (hook.requestId) {
      if (hook.requestId === this.ratedOffer.current?.requestId && this.ratedOffer.current)
        this.ratedOffer.current.hookId = hook.id;
      this.syncPresence();
      return;
    }
    const id = this.poolIdForHook(hook);
    if (this.homePools.some(pool => pool.id === id)) this.seekingPoolId = id;
    this.syncPresence();
  };

  onOwnHookRemoved = (hook: Hook) => {
    this.ratedOffer.removed(hook.id);
    if (this.seekingPoolId === this.poolIdForHook(hook)) this.seekingPoolId = undefined;
    this.syncPresence();
  };

  syncOwnHookPool = () => {
    const ownHook = this.data.hooks.find(hook => hook.action === 'cancel');
    if (ownHook) this.onOwnHookAdded(ownHook);
    else if (!this.anonPoolRequest) this.seekingPoolId = undefined;
    this.syncPresence();
  };

  private readonly poolIdForHook = (hook: Hook): string => {
    if (hook.rankTrack)
      return this.homePools.find(pool => pool.rankTrack === hook.rankTrack)?.id ?? hook.clock;
    if (!hook.moveTime) return hook.clock;
    const first = hook.moveTime.first;
    return `${hook.clock}-m${hook.moveTime.seconds}${first ? `-${first.seconds}x${first.moves}` : ''}`;
  };

  enterPool = (member: PoolMember) => {
    this.setTab('pools');
    this.poolMember = member;
    this.syncPresence();
    this.poolIn();
  };

  leavePool = () => {
    this.ratedOffer.cancel();
    if (!this.poolMember) return;
    this.socket.poolOut(this.poolMember);
    this.poolMember = undefined;
    this.syncPresence();
  };

  poolIn = () => {
    if (!this.poolMember) return;
    this.poolInStorage.fire();
    this.socket.poolIn(this.poolMember);
  };

  hasOngoingRealTimeGame = (requireTurn: boolean) =>
    this.data.kingdomsPlaying?.some(g => g.realTime && !g.hasBots && (g.isMyTurn || !requireTurn)) ||
    this.data.nowPlaying.some(
      nowPlaying =>
        nowPlaying.speed !== 'correspondence' &&
        nowPlaying.speed !== 'unlimited' &&
        (nowPlaying.isMyTurn || !requireTurn) &&
        !nowPlaying.opponent.ai,
    );

  gameActivity = (gameId: string) => {
    if (
      this.data.nowPlaying.some(p => p.gameId === gameId) ||
      this.data.kingdomsPlaying?.some(p => p.gameId === gameId)
    )
      void this.refreshPlaying();
  };

  readonly refreshPlaying = throttlePromise(async () => {
    const res = await xhr.nowPlaying();
    this.data.nowPlaying = res.nowPlaying;
    this.data.kingdomsPlaying = res.kingdomsPlaying;
    this.data.nbNowPlaying = res.nbNowPlaying;
    this.data.nbMyTurn = res.nbMyTurn;
    this.startWatching();
    this.redraw();
  });

  private startWatching() {
    const kingdomIds = (this.data.kingdomsPlaying ?? []).slice(0, 3).map(g => g.gameId);
    for (const [id, source] of this.kingdomsWatching)
      if (!kingdomIds.includes(id)) {
        source.close();
        this.kingdomsWatching.delete(id);
      }
    for (const id of kingdomIds)
      if (!this.kingdomsWatching.has(id)) {
        const source = new EventSource(`/api/three-kingdoms/game/${id}/stream`);
        source.onmessage = event => {
          if (JSON.parse(event.data).position) this.gameActivity(id);
        };
        this.kingdomsWatching.set(id, source);
      }
    // The gateway allows up to 16 watched positions per connection.
    const newIds = this.data.nowPlaying
      .filter(game => game.speed !== 'correspondence' && game.speed !== 'unlimited')
      .slice(0, 16)
      .map(p => p.gameId)
      .filter(id => !this.alreadyWatching.includes(id));
    if (newIds.length) {
      this.socket.send('startWatching', newIds.join(' '));
      newIds.forEach(id => this.alreadyWatching.push(id));
    }
  }

  setRedirecting = () => {
    this.redirecting = true;
    setTimeout(() => {
      this.redirecting = false;
      this.redraw();
    }, 4000);
    this.redraw();
  };

  awake = () => {
    this.socket.realTimeIn();
    void this.fetchSeeks();
  };

  // after click on round "new opponent" button
  // also handles onboardink link for anon users
  private readonly joinPoolFromLocationHash = () => {
    if (location.hash.startsWith('#pool/')) {
      const [, key, blocking] = location.hash.split('/');
      const pool = [...this.pools, ...this.homePools].find(p => p.id === key || p.rankTrack === key);
      if (pool) {
        this.setTab('pools');
        if (pool.ranked) setTimeout(() => this.toggleRatedOffer(pool), 0);
        else if (this.me) this.enterPool({ id: pool.id, blocking });
        else setTimeout(() => this.clickPool(pool.id), 1500);
        history.replaceState(null, '', '/');
      }
    }
  };
}
