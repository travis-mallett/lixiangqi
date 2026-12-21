import type { MoveIntent } from '@lixiangqi/board';

import type { ChatOpts as BaseChatOpts, ChatCtrl, ChatPlugin } from 'lib/chat/interfaces';
import type { GameData, Status, RoundStep, XiangqiNotationStyle } from 'lib/game';
import type { ClockData } from 'lib/game/clock/clockCtrl';
import type { RecordedClockTimeline } from 'lib/game/replay/recordedClockPlayback';
import * as Prefs from 'lib/prefs';
import type { EnhanceOpts } from 'lib/richText';
import type { VNode } from 'lib/view';

import type { CorresClockData } from './corresClock/corresClockCtrl';
import type { RoundSocket } from './socket';

export { type RoundSocket } from './socket';
export { type CorresClockData } from './corresClock/corresClockCtrl';
export type { RoundStep as Step } from 'lib/game';
export type { default as RoundController } from './ctrl';
export type { ClockData } from 'lib/game/clock/clockCtrl';

export interface NvuiPlugin {
  submitMove?: (submitStoredPremove?: boolean) => void;
  playPremove: () => void;
  premoveInput: string;
  render(): VNode;
}

export interface SocketMove {
  u: Uci;
  b?: 1;
}
export interface EventsWithPayload {
  rep: { n: string };
  flag: Color;
  move: SocketMove & { revision: number };
}

export type EventsWithoutPayload =
  | 'moretime'
  | 'berserk'
  | 'rematch-yes'
  | 'rematch-no'
  | 'takeback-yes'
  | 'takeback-no'
  | 'draw-yes'
  | 'draw-no'
  | 'blindfold-yes'
  | 'blindfold-no'
  | 'draw-force'
  | 'bye2'
  | 'resign-force'
  | 'draw-claim'
  | 'resign'
  | 'abort';

export interface RoundSocketSend {
  <K extends keyof EventsWithPayload>(
    type: K,
    data: EventsWithPayload[K],
    opts?: { ackable?: boolean },
    noRetry?: boolean,
  ): void;
  <K extends EventsWithoutPayload>(
    type: K,
    data?: undefined,
    opts?: { ackable?: boolean },
    noRetry?: boolean,
  ): void;
}

export type EncodedDests = Record<string, string[]>;

export interface RoundData extends GameData {
  moveRevision: number;
  presence?: string;
  presenceGroup?: string;
  clock?: ClockData;
  recordedClock?: RecordedClockTimeline;
  pref: Pref;
  steps: RoundStep[];
  possibleMoves?: EncodedDests;
  possibleDrops?: string;
  forecastCount?: number;
  opponentSignal?: number;
  correspondence?: CorresClockData;
  tv?: Tv;
  userTv?: {
    id: UserId;
  };
  expiration?: Expiration;
  local?: RoundProxy;
  noab?: boolean;
}

export interface Expiration {
  idleMillis: number;
  expiresAt: number; // local monotonic deadline, initialized from the server snapshot
  millisToMove: number;
}

export interface Tv {
  channel: string;
  flip: boolean;
}

export interface RoundProxy extends RoundSocket {
  analyse(): void;
  newOpponent(): void;
}

export interface RoundOpts {
  data: RoundData;
  userId?: string;
  noab?: boolean;
  socketSend?: RoundSocketSend;
  onChange(d: RoundData): void;
  onEnd?(): void;
  element?: HTMLElement;
  crosstableEl?: HTMLElement;
  chat?: ChatOpts;
}

export interface ChatOpts extends BaseChatOpts {
  preset?: 'start' | 'end';
  enhance?: EnhanceOpts;
  plugin?: ChatPlugin;
  alwaysEnabled: boolean;
  noteId?: string;
  noteAge?: number;
  noteText?: string;
  instance?: ChatCtrl;
}

export interface ApiMove {
  moveRevision: number;
  reveal?: string;
  captures?: import('lib/game/jieqi').JieqiCapture[];
  variation?: string | null;
  termination?: string | null;
  dests: EncodedDests;
  ply: number;
  fen: string;
  san: string;
  sanZh?: string;
  uci: string;
  clock?: {
    white: Seconds;
    black: Seconds;
    lag?: Centis;
    moveTime?: Seconds;
  };
  status?: Status;
  winner?: Color;
  check?: boolean;
  capture?: boolean;
  threefold?: boolean;
  fiftyMoves?: boolean;
  wDraw?: boolean;
  bDraw?: boolean;
  role?: Role;
  drops?: string;
  promotion?: {
    key: Key;
    pieceClass: Role;
  };
  castle?: {
    king: [Key, Key];
    rook: [Key, Key];
    color: Color;
  };
  isMove?: true;
  isDrop?: true;
  volume?: number;
}

export interface ApiEnd {
  captures?: import('lib/game/jieqi').JieqiCapture[];
  winner?: Color;
  status: Status;
  termination?: string | null;
  abortedBy?: Color;
  rank?: {
    white?: string;
    black?: string;
  };
  boosted: boolean;
  clock?: {
    wc: Centis;
    bc: Centis;
  };
}

export interface Pref {
  animationDuration: number;
  blindfold: boolean;
  clockBar: boolean;
  clockSound: boolean;
  clockTenths: Prefs.ShowClockTenths;
  confirmResign: boolean;
  coords: Prefs.Coords;
  destination: boolean;
  enablePremove: boolean;
  highlight: boolean;
  keyboardMove: boolean;
  voiceMove: boolean;
  moveEvent: Prefs.MoveEvent;
  notationStyle: XiangqiNotationStyle;
  ratings: boolean;
  replay: Prefs.Replay;
  rookCastle?: boolean;
  showCaptured: boolean;
  submitMove: boolean;
  resizeHandle: Prefs.ShowResizeHandle;
}

export interface MoveMetadata extends Pick<MoveIntent, 'premove' | 'holdTime'> {
  preConfirmed?: boolean;
}

export interface RoundTour {
  corresRematchOffline: () => void;
}
