import type { VNode } from 'snabbdom';

import type { ExternalEngineInfo } from 'lib/ceval';
import type { ChatCtrl, ChatPlugin, ChatOpts } from 'lib/chat/interfaces';
import type {
  Player as BasePlayer,
  Status,
  Source,
  Clock,
  MoveTimeLimit,
  XiangqiNotationStyle,
} from 'lib/game';
import type { XiangqiSide as Color } from 'lib/game/xiangqi';
import type { RulesPosition } from 'lib/game/xiangqiNotation';
import type { Coords, MoveEvent } from 'lib/prefs';
import type { EnhanceOpts } from 'lib/richText';
import type {
  PvDataServer,
  ServerEval,
  TreeNode,
  TreeNodeBase,
  TreeNodeLite,
  TreePath,
} from 'lib/tree/types';

import type { ExplorerOpts } from './explorer/interfaces';
import type { AnalyseSocketSend } from './socket';
import type { StudyDataFromServer } from './study/interfaces';
import type { RelayData } from './study/relay/interfaces';
import type * as studyDeps from './study/studyDeps';

export type Player = Omit<BasePlayer, 'color'> & { color: Color };

export interface NvuiPlugin {
  render(deps?: typeof studyDeps): VNode;
}

export interface AnalyseApi {
  socketReceive(type: string, data: any): boolean;
  path(): TreePath;
  setChapter(id: string): void;
}

// similar, but not identical, to game/GameData
export interface AnalyseData {
  game: Game;
  player: Player;
  opponent: Player;
  orientation: Color;
  spectator?: boolean; // for compat with GameData, for game functions
  takebackable: boolean;
  moretimeable: boolean;
  analysis?: Analysis;
  userAnalysis: boolean;
  notebook?: { root: TreeNodeLite };
  tree: TreeNodeBase;
  clock?: Clock;
  pref: AnalysePref;
  userTv?: {
    id: string;
  };
  externalEngines?: ExternalEngineInfo[];
}

export interface AnalysePref {
  coords: Coords;
  showDests?: boolean;
  destination?: boolean;
  highlight?: boolean;
  showCaptured?: boolean;
  animationDuration?: number;
  keyboardMove: boolean;
  moveEvent: MoveEvent;
  notationStyle?: XiangqiNotationStyle;
}

export interface ServerEvalData {
  complete?: boolean;
  ch?: string;
  analysis?: Analysis;
  tree: TreeNodeLite;
  division?: Division;
}

export interface EvalHit {
  position: RulesPosition;
  fen: FEN;
  knodes: number;
  depth: number;
  pvs: PvDataServer[];
  path: string;
}

export interface EvalHitMulti extends EvalScore {
  position: RulesPosition;
  fen: FEN;
}

export interface EvalHitMultiArray {
  multi: EvalHitMulti[];
}

// similar, but not identical, to game/Game
export interface Game {
  id: string;
  status: Status;
  player: Color;
  turns: number;
  fen: FEN;
  startedAtTurn?: number;
  source: Source;
  speed: Speed;
  variant: Variant;
  winner?: Color;
  moveCentis?: number[];
  initialFen?: string;
  importedBy?: string;
  division?: Division;
  perf: string;
  rated?: boolean;
  moveTime?: MoveTimeLimit;
}

export interface Division {
  middle?: number;
  end?: number;
}

export interface Analysis {
  id: string;
  nodesPerMove: number;
  red: AnalysisSide;
  black: AnalysisSide;
  partial?: boolean;
}

export type GamePhase = 'opening' | 'middlegame' | 'endgame';

export interface AnalysisSide {
  acpl: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
  accuracy: number;
  phases?: Partial<Record<GamePhase, number>>;
}

export interface AnalyseOpts {
  scratchpadLifetime?: AbortSignal;
  inGame?: boolean;
  element: HTMLElement;
  data: AnalyseData;
  userId?: string;
  hunter: boolean;
  explorer: ExplorerOpts;
  socketSend: AnalyseSocketSend;
  study?: StudyDataFromServer;
  tagTypes?: string;
  relay?: RelayData;
  $side?: Cash;
  $underboard?: Cash;
  chat?: ChatOpts & {
    plugin: ChatPlugin;
    enhance: EnhanceOpts;
    instance?: ChatCtrl;
  };
  inlinePgn?: string;
  externalEngineEndpoint: string;
  embed?: boolean;
  socketUrl?: string;
  socketVersion?: number;
  analysisInProgress?: boolean;
  analysisRequestUrl?: string;
  watchAnalysis?: (active: boolean) => void;
}

export interface JustCaptured extends Piece {
  promoted?: boolean;
}

export interface EvalGetData {
  position: RulesPosition;
  path: string;
  mpv?: number;
  up?: boolean;
}

export interface EvalPutData extends Omit<ServerEval, 'fen'> {
  position: RulesPosition;
}

export type Conceal = false | 'conceal' | 'hide' | null;
export type ConcealOf = (isMainline: boolean) => (path: TreePath, node: TreeNode) => Conceal;
