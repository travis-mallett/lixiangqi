import { browserId } from './browserId';
import { idleTimer } from './event';
import { defined, myUserId } from './index';
import { log } from './permalog';
import { pubsub, type PubsubEventKey } from './pubsub';
import { storage, once, type LichessStorage } from './storage';
import * as xhr from './xhr';

let siteSocket: WsSocket | undefined;
let currentActivity: string | undefined;
let currentActivityGroup: string | undefined;
const visitorId = browserId();

export function eventuallySetupDefaultConnection(): void {
  setTimeout(() => {
    if (!siteSocket) wsConnect('/socket/v5', false);
  }, 500);
}

type Sri = string;
type Tpe = string;
type Payload = any;
type Version = number;
type MsgBase = {
  t: Tpe;
  d?: Payload;
};
type MsgIn = MsgBase & {
  v?: Version;
};
type MsgOut = MsgBase;
type MsgAck = MsgOut & {
  at: number;
};

interface Options {
  idle: boolean;
  pongTimeout: number; // time to wait for pong before resetting the connection
  pingDelay: number; // time between pong and ping
  autoReconnectDelay: number;
  protocol: string;
  isAuth: boolean;
  debug?: boolean;
  reloadOnResume?: boolean;
}
interface Params extends Record<string, any> {
  sri?: Sri;
  flag?: string;
}

type Settings<T = Tpe> = {
  receive?: (t: T, d: Payload) => void;
  onReconnect?: () => void;
  events: Record<string, (d: Payload | null, msg: MsgIn) => any>;
  params?: Partial<Params>;
  options?: Partial<Options>;
};

export interface SocketSendOpts {
  sign: string;
  ackable: boolean;
  withLag?: boolean;
  millis?: number;
}

export function wsConnect<T extends string = Tpe>(
  url: string,
  version: number | false,
  settings: Partial<Settings<T>> = {},
): WsSocket {
  siteSocket?.dispose();
  return (siteSocket = new WsSocket(url, version, settings));
}

export function wsDestroy(): void {
  siteSocket?.dispose();
  siteSocket = undefined;
}

export function wsSetActivity(activity?: string, group?: string): void {
  if (currentActivity === activity && currentActivityGroup === group) return;
  currentActivity = activity;
  currentActivityGroup = group;
  siteSocket?.send('presence', { activity: activity ?? null, group: group ?? null }, {}, true);
}

export function wsSend(t: string, d?: any, o?: SocketSendOpts, noRetry?: boolean): void {
  siteSocket?.send(t, d, o, noRetry);
}

export function wsSign(s: string): void {
  siteSocket?.sign(s);
}

// A snapshot and the events replayed after it must share the same cursor.
export function wsAcceptSnapshot(version: number): boolean {
  return siteSocket?.acceptSnapshot(version) ?? true;
}

export function wsCancelPendingMove(): void {
  siteSocket?.cancelPendingMove();
}

export function wsHasPendingMove(): boolean {
  return siteSocket?.hasPendingMove() ?? false;
}

export function wsPingInterval(): number {
  return siteSocket?.pingInterval() ?? 0;
}

export function wsAverageLag(): number {
  return siteSocket?.averageLag ?? 0;
}

const isOnline = () => !('onLine' in navigator) || navigator.onLine;

class WsSocket {
  averageLag = 0;

  private readonly settings: Settings;
  private readonly options: Options;
  private version: number | false;
  private readonly pendingEvents = new Map<number, MsgIn>();
  private gapTimer?: Timeout;
  private ws?: WebSocket;
  private pingSchedule: Timeout;
  private connectSchedule: Timeout;
  private readonly ackable = new Ackable((t, d, o) => this.send(t, d, o, true));
  private lastPingTime: number = performance.now();
  private pongCount = 0;
  private tryOtherUrl = false;
  private disconnectedAt?: number;
  private idleCleanup?: () => void;
  private idleDisconnectTimeout?: Timeout;
  private readonly storage: LichessStorage = storage.make('surl18', 30 * 60 * 1000);
  private _sign?: string;
  private resendWhenOpen: [string, Payload, Partial<SocketSendOpts>][] = [];
  private readonly baseUrls = document.body.dataset.socketDomains!.split(',');

  private lastUrl?: string;

  constructor(
    readonly url: string,
    version: number | false,
    settings: Partial<Settings> = {},
  ) {
    this.options = {
      idle: false,
      debug: false,
      pongTimeout: 9000,
      autoReconnectDelay: 3500,
      protocol: location.protocol === 'https:' ? 'wss:' : 'ws:',
      isAuth: !!myUserId(),
      ...settings.options,
      pingDelay: 2500,
    };
    this.settings = {
      receive: settings.receive,
      onReconnect: settings.onReconnect,
      events: settings.events || {},
      params: {
        sri: site.sri,
        visitor: visitorId,
        from: 'website',
        ...settings.params,
      },
    };
    this.version = version;
    pubsub.on('socket.send', this.send);
    this.connect();
  }

  sign = (s: string): void => {
    this._sign = s;
    this.ackable.sign(s);
  };

  private readonly connect = (): void => {
    if (this.ws)
      this.connectionLost(
        this.ws.readyState === WebSocket.CONNECTING ? 'handshake timeout' : 'heartbeat timeout',
      );
    this.lastUrl = xhr.url(this.options.protocol + '//' + this.nextBaseUrl() + this.url, {
      ...this.settings.params,
      activity: currentActivity,
      activityGroup: currentActivityGroup,
      v: this.version === false ? undefined : this.version,
    });
    this.debug('connection attempt to ' + this.lastUrl);
    try {
      const ws = (this.ws = new WebSocket(this.lastUrl));
      ws.onerror = e => this.onError(e);
      ws.onclose = this.onClose;
      ws.onopen = () => {
        const reconnected = this.disconnectedAt !== undefined;
        if (this.disconnectedAt !== undefined)
          void log(
            `Socket ${this.endpoint} transport reopened after ${Math.round(performance.now() - this.disconnectedAt)}ms`,
          );
        this.disconnectedAt = undefined;
        this.lastUrl = ws.url;
        this.debug('connected to ' + this.lastUrl);
        const cl = document.body.classList;
        cl.toggle('reconnected', reconnected);
        if (reconnected) $('#network-status').text(i18n.site.online);
        cl.remove('offline');
        cl.add('online');
        this.onSuccess();
        this.pingNow();
        this.send(
          'presence',
          { activity: currentActivity ?? null, group: currentActivityGroup ?? null },
          {},
          true,
        );
        this.resendWhenOpen.forEach(([t, d, o]) => this.send(t, d, o));
        this.resendWhenOpen = [];
        pubsub.emit('socket.open');
        this.ackable.resend();
        if (reconnected) this.settings.onReconnect?.();
      };
      ws.onmessage = e => {
        if (e.data === '0') return this.pong();
        const m = JSON.parse(e.data);
        if (m.t === 'n') this.pong();
        this.handle(m);
      };
      this.scheduleConnect();
    } catch (e) {
      this.onClose({ code: 4000, reason: String(e) } as CloseEvent);
    }
  };

  send = (t: string, d: Payload, o: Partial<SocketSendOpts> = {}, noRetry = false): void => {
    // A new submission replaces both kinds of pending move. Retransmissions
    // keep their original acknowledgement ID and timing.
    if (t === 'move' && !noRetry) this.cancelPendingMove();
    if (this.ws?.readyState !== WebSocket.OPEN) {
      if (!noRetry) this.resendWhenOpen.push([t, d, o]);
      return;
    }
    const msg: Partial<MsgOut> = { t };
    if (d !== undefined) {
      if (o.withLag) d.l = Math.round(this.averageLag);
      if (defined(o.millis) && o.millis >= 0) d.s = Math.round(o.millis * 0.1).toString(36);
      msg.d = d;
    }
    if (o.ackable) {
      msg.d = msg.d || {}; // can't ack message without data
      this.ackable.register(t, msg.d); // adds d.a, the ack ID we expect to get back
    }

    const message = JSON.stringify(msg);
    if (t === 'racerScore' && o.sign !== this._sign) return;
    if (t === 'move' && o.sign !== this._sign) {
      let stack: string;
      try {
        stack = new Error().stack!.split('\n').join(' / ').replace(/\s+/g, ' ');
      } catch (e: any) {
        stack = `${e.message} ${navigator.userAgent}`;
      }
      if (!stack.includes('round.nvui')) {
        setTimeout(() => {
          if (once(`socket.rep.${Math.round(Date.now() / 1000 / 3600 / 3)}`))
            this.send('rep', { n: `soc: ${message} ${stack}` });
          else wsDestroy();
        }, 10000);
      }
    }
    this.debug('send ' + message);
    this.ws.send(message);
  };

  private readonly scheduleConnect = (delay: number = this.options.pongTimeout): void => {
    if (this.options.idle) delay = 10 * 1000 + Math.random() * 10 * 1000;
    clearTimeout(this.pingSchedule);
    clearTimeout(this.connectSchedule);
    this.connectSchedule = setTimeout(() => {
      document.body.classList.add('offline');
      document.body.classList.remove('online');
      if (isOnline()) $('#network-status').text(i18n?.site?.reconnecting ?? 'Reconnecting');
      else $('#network-status').text(i18n?.site?.noNetwork ?? 'Offline');
      this.tryOtherUrl = true;
      this.connect();
    }, delay);
  };

  private readonly schedulePing = (delay: number): void => {
    clearTimeout(this.pingSchedule);
    this.pingSchedule = setTimeout(this.pingNow, delay);
  };

  private readonly pingNow = (): void => {
    clearTimeout(this.pingSchedule);
    clearTimeout(this.connectSchedule);
    const pingData =
      this.options.isAuth && this.pongCount % 10 === 2
        ? JSON.stringify({
            t: 'p',
            l: Math.round(0.1 * this.averageLag),
          })
        : 'p';
    try {
      this.ws!.send(pingData);
      this.lastPingTime = performance.now();
    } catch (e) {
      this.debug(e, true);
    }
    this.scheduleConnect();
  };

  private readonly computePingDelay = (): number => this.options.pingDelay + (this.options.idle ? 1000 : 0);

  private readonly pong = (): void => {
    clearTimeout(this.connectSchedule);
    this.schedulePing(this.computePingDelay());
    const currentLag = Math.min(performance.now() - this.lastPingTime, 10000);
    this.pongCount++;

    // Average first 4 pings, then switch to decaying average.
    const mix = this.pongCount > 4 ? 0.1 : 1 / this.pongCount;
    this.averageLag += mix * (currentLag - this.averageLag);

    pubsub.emit('socket.lag', this.averageLag);
  };

  private clearGap(): void {
    clearTimeout(this.gapTimer);
    this.gapTimer = undefined;
  }

  private readonly recoverGap = (): void => {
    this.clearGap();
    this.pendingEvents.clear();
    void log(`Socket ${this.endpoint} missing event after version ${this.version}`);
    // A round reconnect requests an authoritative snapshot and protects any
    // outstanding move. Other pages without a recovery path reload as before.
    if (this.settings.onReconnect) this.connect();
    else site.reload();
  };

  private readonly drainEvents = (): void => {
    while (this.version !== false && this.pendingEvents.size) {
      const event = this.pendingEvents.get(this.version + 1);
      if (!event) {
        // Later events cannot postpone the deadline for the missing one.
        this.gapTimer ??= setTimeout(this.recoverGap, 2000);
        return;
      }
      this.version++;
      this.pendingEvents.delete(this.version);
      this.dispatch(event);
    }
  };

  private readonly handle = (m: MsgIn): void => {
    if (!m.v || this.version === false) return this.dispatch(m);
    if (m.v <= this.version || this.pendingEvents.has(m.v)) return;
    if (m.v > this.version + 1) {
      if (this.pendingEvents.size >= 128) return this.recoverGap();
      this.pendingEvents.set(m.v, m);
      this.gapTimer ??= setTimeout(this.recoverGap, 2000);
      return;
    }
    this.clearGap();
    this.version = m.v;
    this.dispatch(m);
    this.drainEvents();
  };

  private dispatch(m: MsgIn): void {
    switch (m.t || false) {
      case false:
        break;
      case 'resync':
        setTimeout(() => site.reload('lila-ws resync'), 500);
        break;
      case 'ack':
        this.ackable.onServerAck(m.d);
        break;
      case 'batch': {
        const socket = this.ws;
        for (const event of m.d) {
          if (this.ws !== socket) break;
          this.handle(event);
        }
        break;
      }
      default:
        // return true in a receive handler to prevent pubsub and events
        if (!this.settings.receive?.(m.t, m.d)) {
          if (this.settings.events[m.t]) {
            if (this.settings.events[m.t](m.d || null, m)) {
              return;
            }
          }
          pubsub.emit(('socket.in.' + m.t) as PubsubEventKey, m.d, m);
        }
    }
  }

  private readonly debug = (msg: unknown, always = false): void => {
    if (always || this.options.debug) console.debug(msg);
  };

  destroy = (): void => {
    clearTimeout(this.pingSchedule);
    clearTimeout(this.connectSchedule);
    this.clearGap();
    this.pendingEvents.clear();
    this.disconnect();
    this.ws = undefined;
  };

  dispose = (): void => {
    this.destroy();
    this.ackable.dispose();
    this.idleCleanup?.();
    this.idleCleanup = undefined;
    clearTimeout(this.idleDisconnectTimeout);
    pubsub.off('socket.send', this.send);
  };

  private readonly disconnect = (): void => {
    const ws = this.ws;
    if (ws) {
      this.debug('Disconnect');
      ws.onerror = ws.onclose = ws.onopen = ws.onmessage = () => {};
      ws.close();
    }
  };

  private readonly onError = (e: unknown): void => {
    this.options.debug = true;
    this.debug(`error: ${e} ${JSON.stringify(e)}`); // e not always from lila
  };

  private readonly onClose = (e: CloseEvent): void => {
    this.connectionLost(`close ${e.code}`);

    this.debug('Will autoreconnect in ' + this.options.autoReconnectDelay);
    this.scheduleConnect(this.options.autoReconnectDelay);
    if (e.wasClean && e.code < 1002) return;

    if (isOnline()) this.tryOtherUrl = true;
    clearTimeout(this.pingSchedule);
  };

  // Player socket URLs contain a private seat ID. Record only the route family.
  private get endpoint(): string {
    return this.url.split('/')[1];
  }

  private readonly connectionLost = (reason: string): void => {
    this.destroy();
    if (this.disconnectedAt === undefined) {
      this.disconnectedAt = performance.now();
      void log(
        `Socket ${this.endpoint} disconnected (${reason}, ${isOnline() ? 'online' : 'offline'}, ${document.visibilityState})`,
      );
      pubsub.emit('socket.close');
    }
  };

  private readonly onSuccess = (): void => {
    if (!pubsub.past('socket.hasConnected')) pubsub.complete('socket.hasConnected');
    if (this.idleCleanup) return;

    this.idleCleanup = idleTimer(
      10 * 60 * 1000,
      () => {
        this.options.idle = true;
        this.idleDisconnectTimeout = setTimeout(() => this.connectionLost('idle'), 2 * 60 * 60 * 1000);
      },
      () => {
        this.options.idle = false;
        clearTimeout(this.idleDisconnectTimeout);
        if (!this.ws) {
          if (this.options.reloadOnResume) location.reload();
          else this.connect();
        }
      },
    );
  };

  private readonly nextBaseUrl = (): string => {
    let url = this.storage.get();
    if (!url || !this.baseUrls.includes(url)) {
      url = this.baseUrls[Math.floor(Math.random() * this.baseUrls.length)];
      this.storage.set(url);
    } else if (this.tryOtherUrl) {
      const i = this.baseUrls.findIndex(u => u === url);
      url = this.baseUrls[(i + 1) % this.baseUrls.length];
      this.storage.set(url);
    }
    this.tryOtherUrl = false;
    return url;
  };

  pingInterval = (): number => this.computePingDelay() + this.averageLag;
  cancelPendingMove(): void {
    this.resendWhenOpen = this.resendWhenOpen.filter(([t]) => t !== 'move');
    this.ackable.messages = this.ackable.messages.filter(m => m.t !== 'move');
  }

  hasPendingMove = (): boolean =>
    this.resendWhenOpen.some(([t]) => t === 'move') || this.ackable.messages.some(m => m.t === 'move');
  acceptSnapshot(version: number): boolean {
    if (this.version === false) return true;
    if (version < this.version) return false;
    if (version > this.version) {
      this.clearGap();
      this.version = version;
      for (const v of this.pendingEvents.keys()) if (v <= version) this.pendingEvents.delete(v);
      // The caller installs the snapshot synchronously after accepting it.
      if (this.pendingEvents.size) queueMicrotask(this.drainEvents);
    }
    return true;
  }
}

class Ackable {
  currentId = 1; // increment with each ackable message sent
  messages: MsgAck[] = [];
  private _sign: string;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(readonly send: (t: string, d: Payload, o?: any) => void) {
    this.timer = setInterval(this.resend, 1200);
  }

  dispose = (): void => clearInterval(this.timer);

  sign = (s: string): string => (this._sign = s);

  resend = (): void => {
    const resendCutoff = performance.now() - 2500;
    this.messages.forEach(m => {
      if (m.at < resendCutoff) this.send(m.t, m.d, { sign: this._sign });
    });
  };

  register = (t: string, d: Payload): void => {
    d.a = this.currentId++;
    this.messages.push({
      t,
      d,
      at: performance.now(),
    });
  };

  onServerAck = (id: number): void => {
    this.messages = this.messages.filter(m => m.d.a !== id);
  };
}
