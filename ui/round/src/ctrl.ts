/// <reference types="../types/ab" />

import {
  recordedPosition,
  positionToFen,
  type BoardView,
  type MoveIntent,
  type BoardMark,
  type BoardEffect,
} from '@lixiangqi/board';
import * as ab from 'ab/round';
import { ctrl as makeKeyboardMove, type KeyboardMove } from 'keyboard-move';
import { makeVoiceMove, type VoiceMove } from 'voice';

import { defined, type Toggle, type Prop, toggle, requestIdleCallbackSafe, memoize } from 'lib';
import { xiangqiPosition } from 'lib/board';
import * as game from 'lib/game';
import { isXiangqiCapture, plyOpponentColor } from 'lib/game';
import {
  isBanqiBoardWin,
  isXiangqiMate,
  richJungleDenEnd,
  traditionalJungleWin,
} from 'lib/game/adjudication';
import { recordGuestAiWin } from 'lib/game/aiProgress';
import { plyToTurn, plyColor } from 'lib/game/chess';
import { ClockCtrl, type ClockOpts } from 'lib/game/clock/clockCtrl';
import { retractGameNotebook, type InGameAnalysis } from 'lib/game/gameNotebook';
import type { MoveRootCtrl } from 'lib/game/moveRootCtrl';
import {
  isRecordedClockTimeline,
  RecordedClockPlayback,
  type RecordedClockFrame,
  type RecordedClockPosition,
} from 'lib/game/replay/recordedClockPlayback';
import { game as gameRoute } from 'lib/game/router';
import { playing } from 'lib/game/status';
import viewStatus from 'lib/game/view/status';
import { licon } from 'lib/licon';
import notify from 'lib/notification';
import { Replay } from 'lib/prefs';
import { pubsub } from 'lib/pubsub';
import { wsHasPendingMove, type SocketSendOpts } from 'lib/socket';
import { storage, once, storedBooleanProp, type LichessBooleanStorage } from 'lib/storage';
import type { QuestionOpts } from 'lib/types';
import * as wakeLock from 'lib/wakeLock';

import * as blur from './blur';
import * as ground from './board';
import * as cevalSub from './cevalSub';
import { CorresClockController } from './corresClock/corresClockCtrl';
import type {
  Step,
  RoundOpts,
  RoundData,
  SocketMove,
  MoveMetadata,
  NvuiPlugin,
  RoundTour,
  ApiMove,
  ApiEnd,
} from './interfaces';
import { init as keyboardInit } from './keyboard';
import MoveOn from './moveOn';
import { isPlayGuideVariant, PlayGuideCtrl } from './playGuide';
import Server from './server';
import { make as makeSocket, type RoundSocket } from './socket';
import * as title from './title';
import TransientMove from './transientMove';
import * as util from './util';
import { endGameView } from './view/main';
import { userTxt } from './view/user';
import * as xhr from './xhr';

type GoneBerserk = Partial<ByColor<boolean>>;

export default class RoundController implements MoveRootCtrl {
  gameAnalysis?: InGameAnalysis;
  analysisActive = false;
  analysisLoading = false;
  private notebookUpdate?: 'position' | number;

  syncForecasts(version?: number): void {
    if (this.analysisActive) void this.gameAnalysis?.syncForecasts(version);
    else if (this.analysisLoading && this.notebookUpdate !== 'position')
      this.notebookUpdate = Math.max(this.notebookUpdate ?? 0, version ?? 0);
  }

  private syncNotebookPosition(returnToPlay: boolean): void {
    if (this.analysisActive) {
      if (returnToPlay) {
        this.analysisActive = false;
        void this.gameAnalysis!.close().then(saved => {
          if (!saved) window.alert(i18n.site.notebookSaveFailed);
        });
        this.board.setInteraction(ground.interaction(this));
      } else void this.gameAnalysis!.refresh().catch(() => this.redraw());
    } else if (this.analysisLoading) this.notebookUpdate = 'position';
  }

  toggleGameAnalysis = async (): Promise<void> => {
    if (
      this.analysisLoading ||
      this.data.player.spectator ||
      (!this.analysisActive && !game.playable(this.data))
    )
      return;
    this.analysisLoading = true;
    this.board.setInteraction(ground.interaction(this));
    this.redraw();
    try {
      if (this.analysisActive) {
        const saved = await this.gameAnalysis!.close();
        if (saved || (this.gameAnalysis!.notesConflict && window.confirm(i18n.site.notebookDiscard))) {
          await retractGameNotebook();
          if (!saved) this.gameAnalysis = undefined;
          this.analysisActive = false;
        }
      } else {
        this.notebookUpdate = undefined;
        this.board.cancelInput();
        this.cancelPremove();
        if (this.toSubmit) this.submitMove(false);
        if (this.gameAnalysis) await this.gameAnalysis.refresh();
        else {
          await site.asset.loadCssPath('analyse.gameNotebook');
          this.gameAnalysis = await site.asset.loadEsm<InGameAnalysis>('analyse.gameNotebook', {
            init: {
              gameId: this.data.game.id,
              userId: this.data.player.user?.id,
              redraw: this.redraw,
              exit: this.toggleGameAnalysis,
            },
          });
        }
        // The initial snapshot may predate a change received while loading.
        while (this.notebookUpdate !== undefined && game.playable(this.data)) {
          const update = this.notebookUpdate;
          this.notebookUpdate = undefined;
          if (update === 'position') await this.gameAnalysis.refresh();
          else await this.gameAnalysis.syncForecasts(update || undefined);
        }
        this.analysisActive = game.playable(this.data);
      }
    } catch {
      window.alert(i18n.site.notebookLoadFailed);
    } finally {
      this.analysisLoading = false;
      this.board.setInteraction(ground.interaction(this));
      this.redraw();
    }
  };
  data: RoundData;
  socket: RoundSocket;
  board: BoardView;
  private optimisticMoveId?: string;
  private expirationTimer?: Timeout;
  private inputExpired = false;
  clock?: ClockCtrl;
  recordedClockPlayback?: RecordedClockPlayback;
  private latestClock?: {
    white: number;
    black: number;
    moveTime?: number;
    ticking?: Color;
    updatedAt: number;
  };
  corresClock?: CorresClockController;
  keyboardMove?: KeyboardMove;
  voiceMove?: VoiceMove;
  playGuide?: PlayGuideCtrl;
  moveOn: MoveOn;
  ply: number;
  firstSeconds = true;
  flip = false;
  menu: Toggle;
  confirmMoveToggle: Toggle;
  loading = false;
  loadingTimeout: number;
  redirecting = false;
  transientMove?: TransientMove;
  private proposedMove?: { move: SocketMove; key: symbol };
  get toSubmit() {
    return this.proposedMove?.move;
  }
  set toSubmit(move: SocketMove | undefined) {
    if (this.proposedMove) this.voiceMove?.cancelResponse('submitMove');
    // Replacing a pass with a move keeps the same prompt text, but needs new click handlers.
    this.proposedMove = move && { move, key: Symbol() };
    this.transientMove?.protectNavigation(!!move || this.transientMove.current !== undefined);
  }
  goneBerserk: GoneBerserk = {};
  resignConfirm?: Timeout = undefined;
  private presentedResultFor?: string;
  drawConfirm?: Timeout = undefined;
  preventDrawOffer?: Timeout = undefined;
  // will be replaced by view layer
  autoScroll: () => void = () => {};
  shouldSendMoveTime = false;
  sign: string = Math.random().toString(36);
  keyboardHelp: boolean = location.hash === '#keyboard';
  blindfoldStorage: LichessBooleanStorage;
  server: Server;
  nvui?: NvuiPlugin;
  vibration: Prop<boolean> = storedBooleanProp('vibration', false);

  constructor(
    readonly opts: RoundOpts,
    readonly redraw: Redraw,
  ) {
    util.upgradeServerData(opts.data);

    const d = (this.data = opts.data);
    recordGuestAiWin(d);

    this.ply = util.lastPly(d);
    this.goneBerserk[d.player.color] = d.player.berserk;
    this.goneBerserk[d.opponent.color] = d.opponent.berserk;
    setTimeout(() => {
      this.firstSeconds = false;
      this.redraw();
    }, 3000);
    this.socket = d.local ?? makeSocket(opts.socketSend!, this);
    this.blindfoldStorage = storage.boolean(`blindfold.${this.data.player.user?.id ?? 'anon'}`);

    this.updateClockCtrl();
    this.captureLatestClock(d.clock);
    setTimeout(() => {
      this.initRecordedClockPlayback();
      this.redraw();
    });
    this.setQuietMode();
    this.confirmMoveToggle = toggle(d.pref.submitMove);
    this.moveOn = new MoveOn(this, 'move-on');
    if (!d.local) this.transientMove = new TransientMove(this.socket);
    this.server = new Server(() => this.data);

    this.menu = toggle(false, redraw);
    if (isPlayGuideVariant(d.game.variant.key) && !d.player.spectator)
      this.playGuide = new PlayGuideCtrl(d.game.variant.key, redraw);
    // Socket events can arrive before NVUI. Its board must outlive the initial visual vnode.
    if (site.blindMode) {
      const board = ground.createRoundBoard(document.createElement('div'), this);
      this.setBoard(board);
      window.addEventListener('pagehide', () => board.destroy(), { once: true });
    }
    const nvuiPromise = site.blindMode && site.asset.loadEsm<NvuiPlugin>('round.nvui', { init: this });
    setTimeout(async () => {
      if (nvuiPromise) {
        this.nvui = await nvuiPromise;
        this.redraw();
      }
      this.delayedInit();
    }, 200);

    this.scheduleExpiration();

    if (!document.referrer?.includes('/serviceWorker.')) setTimeout(this.showYourMoveNotification, 500);

    // at the end:
    pubsub.on('jump', ply => {
      this.jump(parseInt(ply));
      this.syncRecordedClockForPly();
      this.redraw();
    });

    if (!this.opts.noab && this.isPlaying()) ab.init(this);
  }

  private readonly scheduleExpiration = () => {
    clearTimeout(this.expirationTimer);
    const expiration = this.data.expiration;
    if (!expiration) return;
    this.expirationTimer = setTimeout(
      () => {
        this.updateClockInput();
        this.redraw();
        if (util.firstMoveMillis(expiration) > 0) this.scheduleExpiration();
      },
      Math.min(250, util.firstMoveMillis(expiration)),
    );
  };

  myTimeIsUp = (): boolean =>
    game.isPlayerTurn(this.data) &&
    ((!!this.data.expiration && !this.data.swiss && util.firstMoveMillis(this.data.expiration) === 0) ||
      !!this.clock?.expired(this.data.player.color) ||
      this.corresClock?.millisOf(this.data.player.color) === 0);

  updateClockInput = (): void => {
    const expired = this.myTimeIsUp();
    if (!this.board || expired === this.inputExpired) return;
    this.inputExpired = expired;
    if (expired && this.transientMove?.current === undefined) {
      this.clearMovePreview();
      this.board.cancelInput();
      ground.sync(this, this.stepAt(this.ply), false, { kind: 'correction' });
    } else this.board.setInteraction(ground.interaction(this));
    this.pluginUpdate(this.stepAt(this.ply).fen);
  };

  private readonly canSubmitMove = (): boolean =>
    !this.data.janggiSetup &&
    game.isPlayerTurn(this.data) &&
    !this.replaying() &&
    !this.myTimeIsUp() &&
    this.transientMove?.current === undefined;

  onBoardMove = (move: MoveIntent): void => {
    if (!this.canSubmitMove()) {
      this.updateClockInput();
      return;
    }
    if (!this.keyboardMove?.usedNotation && !this.opts.noab)
      ab.move(
        this,
        { premove: move.premove, ctrlKey: move.controlKey, holdTime: move.holdTime },
        pubsub.emit,
      );
    this.optimisticMoveId = `${this.ply + 1}:${move.from}${move.to}`;
    this.board.presentTransition({
      kind: 'optimistic',
      id: this.optimisticMoveId,
      effects: [],
    });
    this.sendMove(move.from, move.to, { premove: move.premove, holdTime: move.holdTime });
  };

  private readonly isSimulHost = () => this.data.simul && this.data.simul.hostId === this.opts.userId;

  lastPly = (): number => util.lastPly(this.data);

  replaying = (): boolean => this.ply !== this.lastPly() && !this.data.local;

  canToggleRecordedClockPlayback = (): boolean =>
    util.canToggleRecordedClockPlayback(this.data, this.recordedClockPlayback);

  toggleRecordedClockPlayback = (): void => this.recordedClockPlayback?.toggle();

  userJump = (ply: Ply): void => {
    this.board.select();
    const previousPly = this.ply;
    if (ply !== previousPly || this.toSubmit) this.jump(ply);
    if (this.ply !== previousPly) site.sound.saySan(this.stepAt(this.ply).san, true);
    else this.redraw();
    this.syncRecordedClockForPly();
  };

  userJumpPlyDelta = (plyDelta: Ply): void => this.userJump(this.ply + plyDelta);

  isPlaying = (): boolean => game.isPlayerPlaying(this.data);

  private clearMovePreview(): void {
    this.toSubmit = undefined;
    this.optimisticMoveId = undefined;
  }

  jump = (ply: Ply): void => {
    // Even the current ply can sit behind an unconfirmed move.
    if (this.toSubmit) this.clearMovePreview();
    ply = Math.max(util.firstPly(this.data), Math.min(this.lastPly(), ply));
    const isBackward = ply < this.ply;
    const previousFen = this.stepAt(this.ply).fen;
    const previousPly = this.ply;
    this.ply = ply;
    const s = this.stepAt(ply);
    this.board.cancelInput();
    const delta = ply - previousPly;
    ground.sync(this, s, this.isPlaying(), {
      kind: Math.abs(delta) === 1 ? (isBackward ? 'backward' : 'forward') : 'jump',
      effects:
        delta === 1
          ? [
              ...((s.capture ?? isXiangqiCapture(previousFen, s.fen)) ? ['capture' as const] : []),
              ...(s.check ? ['check' as const] : []),
              ...(s.mate ||
              (ply === this.lastPly() &&
                (isBanqiBoardWin(this.data.game.variant.key, this.data.game.termination) ||
                  traditionalJungleWin(this.board.element.dataset.board, this.data.game.termination)))
                ? ['checkmate' as const]
                : []),
            ]
          : delta === -1
            ? []
            : undefined,
    });
    this.autoScroll();
    pubsub.emit('ply', ply);
    this.pluginUpdate(s.fen);
  };

  canMove = (): boolean => this.canSubmitMove() && ground.playerArmy(this) === this.board.position().active;

  replayEnabledByPref = (): boolean => {
    const d = this.data;
    return (
      d.pref.replay === Replay.Always ||
      (d.pref.replay === Replay.OnlySlowGames &&
        (d.game.speed === 'classical' || d.game.speed === 'correspondence'))
    );
  };

  isLate = (): boolean => this.replaying() && playing(this.data);

  playerAt = (position: game.TopOrBottom): game.Player =>
    this.flip !== (position === 'top') ? this.data.opponent : this.data.player;

  flipNow = (): void => {
    this.flip = !this.nvui && !this.flip;
    this.board.setPresentation({
      ...this.board.getPresentation(),
      perspective: ground.boardOrientation(this.data, this.flip) === 'white' ? 'red' : 'black',
    });
    pubsub.emit('flip', this.flip);
    this.redraw();
  };

  setTitle = (): void => title.set(this);

  actualSendMove = (data: SocketMove, meta: MoveMetadata = { premove: false }): boolean => {
    if (data.revision !== this.data.moveRevision || !this.canSubmitMove()) {
      this.updateClockInput();
      return false;
    }
    const socketOpts: SocketSendOpts = {
      sign: this.sign,
      ackable: true,
    };
    if (this.clock) {
      socketOpts.withLag = !this.shouldSendMoveTime || !this.clock.isRunning();
      if (meta.premove && this.shouldSendMoveTime) {
        this.clock.hardStopClock();
        socketOpts.millis = 0;
      } else {
        const moveMillis = this.clock.stopClock();
        if (moveMillis !== undefined && this.shouldSendMoveTime) {
          socketOpts.millis = moveMillis;
        }
      }
    }
    this.socket.send('move', data, socketOpts);

    this.transientMove?.register();
    this.redraw();
    return true;
  };

  pluginMove = (orig: string, dest: string, _role?: Role, preConfirmed?: boolean): void => {
    if (!this.canSubmitMove() || !this.board.allowsMove(orig, dest)) return;
    const position = this.board.position();
    this.optimisticMoveId = `${this.ply + 1}:${orig}${dest}`;
    this.board.display(recordedPosition(position, orig + dest, position.active === 'red' ? 'black' : 'red'), {
      kind: 'optimistic',
      id: this.optimisticMoveId,
      effects: [],
    });
    this.sendMove(orig, dest, { premove: false, preConfirmed });
  };

  pluginUpdate = (fen: string): void => {
    this.voiceMove?.update({ fen, canMove: this.canMove() });
    this.keyboardMove?.update({ fen, canMove: this.canMove() });
  };

  sendMove = (orig: string, dest: string, meta: MoveMetadata): void => {
    if (this.analysisActive || this.analysisLoading) return;
    const move: SocketMove = { u: orig + dest, revision: this.data.moveRevision };
    if (blur.get()) move.b = 1;
    this.resign(false);

    if (!meta.preConfirmed && this.confirmMoveToggle() && !meta.premove) {
      if (site.sound.speech()) {
        const spoken = `${move.u}. confirm?`;
        site.sound.say(spoken, false, true);
      }
      this.toSubmit = move;
      this.redraw();
      return;
    }
    this.actualSendMove(move, { premove: meta.premove });
  };

  showYourMoveNotification = (): void => {
    if (this.data.local) return;
    const d = this.data;
    const opponent = $('body').hasClass('zen')
      ? i18n.site.roundOpponent
      : userTxt(d.opponent, d.game.variant.key);
    const joined = i18n.site.roundOpponentJoined(opponent);
    if (game.isPlayerTurn(d))
      notify(() => {
        let txt = d.janggiSetup ? i18n.site.janggiFormation : i18n.site.yourTurn;
        if (this.ply < 1) txt = `${joined}\n${txt}`;
        else {
          let move = util.lastStep(this.data).san;
          const turn = plyToTurn(this.ply);
          move = `${turn}${this.ply % 2 === 1 ? '.' : '...'} ${move}`;
          txt = `${opponent}\nplayed ${move}.\n${txt}`;
        }
        return txt;
      });
    else if (this.isPlaying() && this.ply < 1) notify(joined);
  };

  playerByColor = (c: Color): game.Player => this.data[c === this.data.player.color ? 'player' : 'opponent'];

  apiMove = (o: ApiMove): true => {
    const d = this.data;
    const previousRevision = d.moveRevision;
    const playing = this.isPlaying();
    // A move can overtake a takeback snapshot. Never append it to the old line
    // or let a premove run on a position we haven't reconstructed.
    if (o.ply !== this.lastPly() + 1 || (!d.player.spectator && o.moveRevision !== previousRevision + 1)) {
      if (this.toSubmit) this.jump(this.ply);
      this.cancelPremove();
      this.gameAnalysis?.disarmGuestPlan();
      this.redraw();
      this.socket.recover();
      return true;
    }
    // Another session can play our move while a confirmation is still open.
    if (this.toSubmit) this.clearMovePreview();
    d.moveRevision = o.moveRevision;
    d.game.turns = o.ply;
    d.game.variation = o.variation;
    d.game.termination = o.termination;
    d.game.player = plyColor(o.ply);
    const playedColor = plyOpponentColor(o.ply);
    const activeColor = d.player.color === d.game.player;
    if (o.status) d.game.status = o.status;
    if (o.winner) d.game.winner = o.winner;
    recordGuestAiWin(d);
    this.playerByColor('white').offeringDraw = o.wDraw;
    this.playerByColor('black').offeringDraw = o.bDraw;
    d.possibleMoves = activeColor ? o.dests : undefined;
    d.possibleDrops = activeColor ? o.drops : undefined;
    this.setTitle();
    if (!this.replaying()) {
      this.ply++;
      const effects: BoardEffect[] = [];
      if (o.capture) effects.push('capture');
      if (o.check) effects.push('check');
      if (
        isXiangqiMate(o.status?.name, o.termination) ||
        isBanqiBoardWin(d.game.variant.key, o.termination) ||
        traditionalJungleWin(this.board.element.dataset.board, o.termination)
      )
        effects.push('checkmate');
      const optimistic = this.optimisticMoveId === `${o.ply}:${o.uci}`;
      if (optimistic) this.optimisticMoveId = undefined;
      this.board.display(xiangqiPosition(o.fen, o.uci, !!o.check), {
        kind: optimistic ? 'confirmation' : 'forward',
        id: `${o.ply}:${o.uci}`,
        effects,
      });
      if (this.googlyEyes) this.board.setMarks(this.googlyEyes(), 'annotation');
      blur.onMove();
      pubsub.emit('ply', this.ply);
    }
    d.game.threefold = !!o.threefold;
    d.game.fiftyMoves = !!o.fiftyMoves;
    const step: Step = {
      ply: o.ply,
      fen: o.fen,
      san: util.roundMoveNotation(o, d.pref.notationStyle),
      uci: o.uci,
      check: o.check,
      capture: o.capture,
      reveal: o.reveal,
      mate: isXiangqiMate(o.status?.name, o.termination),
    };
    if (o.captures) {
      step.captures = o.captures;
      this.data.game.captures = step.captures;
    }
    d.steps.push(step);
    const follows = this.gameAnalysis?.follows(o.ply, o.uci, o.fen);
    const reply = activeColor && follows && this.gameAnalysis?.localReply(o.ply);
    this.syncNotebookPosition(activeColor && !follows);
    this.reconcileBanqiBot();
    game.setOnGame(d, playedColor, true);
    this.data.forecastCount = undefined;
    if (o.clock) {
      this.shouldSendMoveTime = true;
      const oc = o.clock,
        delay = playing && activeColor ? 0 : oc.lag || 1;
      this.captureLatestClock(oc, delay);
      if (d.clock) {
        d.clock.white = oc.white;
        d.clock.black = oc.black;
      }
      this.appendRecordedClock(oc, playedColor);
      if (this.clock && !(this.recordedClockPlayback && this.replaying()))
        this.clock.setClock({
          white: oc.white,
          black: oc.black,
          moveTime: oc.moveTime,
          ticking: this.tickingClockColor(),
          delay,
        });
      else if (this.corresClock) this.corresClock.update(oc.white, oc.black);
    }
    if (this.data.expiration) {
      if (game.bothPlayersHavePlayed(d) || !game.playable(d)) d.expiration = undefined;
      else this.data.expiration.expiresAt = performance.now() + this.data.expiration.millisToMove;
      this.scheduleExpiration();
    }
    this.inputExpired = this.myTimeIsUp();
    if (this.ply === step.ply) this.board.setInteraction(ground.interaction(this));
    this.redraw();
    if (playing && playedColor === d.player.color) {
      this.transientMove?.clear();
      this.moveOn.next();
      cevalSub.publish(d, o);
    }
    if (!this.replaying() && playedColor !== d.player.color) {
      if (this.vibration() && 'vibrate' in navigator) navigator.vibrate(100);
      // prevent race conditions with explosions and premoves
      // https://github.com/lichess-org/lila/issues/343
      const premovePly = this.ply;
      const premoveFen = step.fen;
      const revision = d.moveRevision;
      setTimeout(() => {
        if (
          revision !== this.data.moveRevision ||
          !this.canSubmitMove() ||
          this.ply !== premovePly ||
          this.stepAt(this.ply).fen !== premoveFen
        )
          return;
        if (reply && this.gameAnalysis?.localReply(premovePly) === reply && !this.toSubmit) {
          this.actualSendMove({ u: reply, revision }, { premove: true });
          return;
        }
        if (this.nvui) this.nvui.playPremove(previousRevision);
        else if (!this.board.playPremove()) {
          this.showYourMoveNotification();
        }
      }, 1);
    }
    this.autoScroll();
    this.onChange();
    this.pluginUpdate(step.fen);
    site.sound.saySan(step.san);
    this.server.alive();
    return true; // prevents default socket pubsub
  };

  reload = (d: RoundData, recovering = false): void => {
    const newlyFinished = game.playable(this.data) && !game.playable(d);
    const previous = this.data;
    const posChanged =
      d.moveRevision !== this.data.moveRevision ||
      d.steps.length !== this.data.steps.length ||
      util.lastStep(d).fen !== util.lastStep(this.data).fen;
    const samePosition = !posChanged && game.isPlayerTurn(d);
    if (posChanged) this.ply = util.lastPly(d);
    util.upgradeServerData(d);
    this.data = d;
    this.reconcileBanqiBot();
    // A reconnect flushes queued moves before this snapshot request, but the server can answer it first.
    if (this.transientMove?.current !== undefined && samePosition && (recovering || wsHasPendingMove()))
      this.transientMove.register();
    else if (this.transientMove?.current !== undefined) this.transientMove.clear();
    this.scheduleExpiration();
    recordGuestAiWin(d);
    this.shouldSendMoveTime = false;
    this.updateClockCtrl();
    this.captureLatestClock(d.clock);
    this.initRecordedClockPlayback();
    if (newlyFinished) {
      this.endWithData({
        ...d.game,
        boosted: !!d.game.boosted,
        clock: d.clock && { wc: d.clock.white * 100, bc: d.clock.black * 100 },
      });
      return;
    }
    if (this.clock && !(this.recordedClockPlayback && this.replaying()))
      this.clock.setClock({
        white: d.clock!.white,
        black: d.clock!.black,
        moveTime: d.clock!.moveTime,
        ticking: this.tickingClockColor(),
      });
    if (this.corresClock) this.corresClock.update(d.correspondence!.white, d.correspondence!.black);
    this.inputExpired = this.myTimeIsUp();
    const keepPreview =
      samePosition && !this.inputExpired && (!!this.toSubmit || this.transientMove?.current !== undefined);
    if (!keepPreview) {
      this.clearMovePreview();
      if (posChanged || !this.replaying()) ground.reload(this);
    }
    if (posChanged) {
      this.cancelPremove();
      if (this.gameAnalysis || this.analysisLoading) {
        // Guest plans keep running after closing the panel. Check each missed move, but
        // never play a reply from a snapshot. A takeback can return to the same FEN.
        const offset = previous.steps.length;
        const added = d.steps.length - offset;
        const advanced =
          added > 0 &&
          d.moveRevision === previous.moveRevision + added &&
          d.steps[offset - 1].fen === util.lastStep(previous).fen;
        if (!advanced) this.gameAnalysis?.disarmGuestPlan();
        const deviated =
          !advanced ||
          d.steps.slice(offset).some(step => {
            if (!step.uci) {
              this.gameAnalysis?.disarmGuestPlan();
              return true;
            }
            const follows = this.gameAnalysis?.follows(step.ply, step.uci, step.fen);
            return !follows && plyColor(step.ply) === d.player.color;
          });
        this.syncNotebookPosition(deviated);
      }
    } else if (recovering) this.syncForecasts();
    this.setTitle();
    this.moveOn.next();
    this.setQuietMode();
    this.redraw();
    this.autoScroll();
    this.onChange();
    this.setLoading(false);
    this.pluginUpdate(util.lastStep(this.data).fen);
  };

  endWithData = (o: ApiEnd): void => {
    const d = this.data;
    d.game.winner = o.winner;
    d.game.status = o.status;
    if (o.captures) d.game.captures = o.captures;
    recordGuestAiWin(d);
    if (o.termination !== undefined) d.game.termination = o.termination;
    d.game.variation = undefined;
    d.game.abortedBy = o.abortedBy;
    d.game.boosted = o.boosted;
    if (o.rank) {
      d.player.rank = o.rank[d.player.color];
      d.opponent.rank = o.rank[d.opponent.color];
    }
    if (this.presentedResultFor === d.game.id) {
      this.redraw();
      return;
    }
    d.player.blindfold = false;
    this.nvui?.cancelPremove();
    d.expiration = undefined;
    clearTimeout(this.expirationTimer);
    this.transientMove?.clear();
    const finalTransition = this.optimisticMoveId ? 'correction' : 'jump';
    this.clearMovePreview();
    this.ply = this.lastPly();
    const finalStep = util.lastStep(d);
    d.game.fen = finalStep.fen;
    this.board.cancelInput();
    ground.sync(this, finalStep, false, { kind: finalTransition });
    const banqiWinner = d.game.variant.key === 'banqi' && !!o.winner;
    if (banqiWinner)
      this.board.presentTransition({
        kind: 'confirmation',
        id: `${finalStep.ply}:${finalStep.uci}`,
        effects: ['checkmate'],
      });
    pubsub.emit('ply', this.ply);
    this.pluginUpdate(finalStep.fen);
    this.syncRecordedClockForPly();
    if (!d.player.spectator && d.game.turns > 1) {
      const key = o.winner ? (d.player.color === o.winner ? 'victory' : 'defeat') : 'draw';
      // The sound service suppresses result sounds for checkmate, which has dedicated audio.
      if (
        banqiWinner ||
        isXiangqiMate(o.status.name, d.game.termination) ||
        traditionalJungleWin(this.board.element.dataset.board, d.game.termination) ||
        richJungleDenEnd(
          this.board.element.dataset.board,
          this.board.element.dataset.pieceSet,
          d.game.termination,
        )
      )
        site.sound.playAndDelayMateResultIfNecessary(key);
      else site.sound.play(key);
    }
    this.onTimeTrouble(false);
    endGameView();
    this.setTitle();
    this.moveOn.next();
    this.setQuietMode();
    this.setLoading(false);
    if (this.clock && o.clock)
      this.clock.setClock({
        white: o.clock.wc * 0.01,
        black: o.clock.bc * 0.01,
        ticking: undefined,
      });
    else this.clock?.stopClock();
    if (o.clock)
      this.latestClock = {
        white: o.clock.wc * 0.01,
        black: o.clock.bc * 0.01,
        updatedAt: performance.now(),
      };
    this.redraw();
    this.autoScroll();
    this.onChange();
    if (d.tv) setTimeout(site.reload, 10000);
    wakeLock.release();
    if (this.data.game.status.name === 'started') site.sound.saySan(this.stepAt(this.ply).san, false);
    else site.sound.say(viewStatus(this.data), false, false, true);
    this.server.alive();
    this.presentedResultFor = d.game.id;
    this.opts.onEnd?.();
    if (
      !d.player.spectator &&
      o.status.name === 'outoftime' &&
      this.board.position().active === (d.opponent.color === 'white' ? 'red' : 'black')
    ) {
      notify(viewStatus(this.data));
    }
  };

  challengeRematch = async (): Promise<void> => {
    if (this.data.game.id !== 'synthetic') await xhr.challengeRematch(this.data.game.id);
    pubsub.emit('challenge-app.open');
    if (once('rematch-challenge')) {
      setTimeout(async () => {
        const [tour] = await Promise.all([
          site.asset.loadEsm<RoundTour>('round.tour'),
          site.asset.loadCssPath('bits.shepherd'),
        ]);
        tour.corresRematchOffline();
      }, 1000);
    }
  };

  private updateClockCtrl() {
    const d = this.data;
    if (d.clock) {
      this.corresClock = undefined;
      this.clock ??= new ClockCtrl(d.clock, d.pref, this.tickingClockColor(), this.makeClockOpts());
      this.clock.alarmAction = {
        seconds: 60,
        fire: () => this.onTimeTrouble(true),
      };
    } else {
      this.clock = undefined;
      if (!d.correspondence) this.corresClock = undefined;
      else
        this.corresClock ??= new CorresClockController(this, d.correspondence, () => {
          this.updateClockInput();
          this.socket.outoftime();
        });
    }
  }

  private initRecordedClockPlayback(): void {
    this.recordedClockPlayback?.destroy();
    this.recordedClockPlayback = undefined;
    const timeline = this.data.recordedClock;
    if (!isRecordedClockTimeline(timeline) || !this.clock || !this.data.tv || !this.data.player.spectator)
      return;
    this.recordedClockPlayback = new RecordedClockPlayback(timeline, {
      currentPosition: () => this.recordedPositionForPly(this.ply),
      goToPosition: position => {
        this.jump(timeline.startPly + position);
        this.autoScroll();
      },
      renderClock: this.renderRecordedClock,
      stateChanged: this.redraw,
      ended: this.restoreLatestClock,
    });
    if (!this.replaying()) this.restoreLatestClock();
  }

  private recordedPositionForPly(ply: number): number {
    const timeline = this.data.recordedClock;
    return timeline ? Math.max(0, Math.min(timeline.positions.length - 1, ply - timeline.startPly)) : 0;
  }

  private syncRecordedClockForPly(): void {
    if (!this.recordedClockPlayback) return;
    this.recordedClockPlayback.select(this.recordedPositionForPly(this.ply));
    if (this.ply === this.lastPly()) this.restoreLatestClock();
  }

  private readonly renderRecordedClock = (frame: RecordedClockFrame): void => {
    this.clock?.setClock({
      white: frame.white / 1000,
      black: frame.black / 1000,
      ticking: frame.activeColor,
    });
    this.redraw();
  };

  private readonly restoreLatestClock = (): void => {
    if (!this.clock || !this.latestClock) return;
    const latest = this.latestClock;
    const elapsed = latest.ticking ? Math.max(0, performance.now() - latest.updatedAt) / 1000 : 0;
    const white = latest.ticking === 'white' ? Math.max(0, latest.white - elapsed) : latest.white;
    const black = latest.ticking === 'black' ? Math.max(0, latest.black - elapsed) : latest.black;
    this.clock.setClock({
      white,
      black,
      moveTime: latest.moveTime === undefined ? undefined : Math.max(0, latest.moveTime - elapsed),
      ticking: latest.ticking,
    });
    this.redraw();
  };

  private captureLatestClock(
    clock: { white: number; black: number; moveTime?: number } | undefined,
    delay = 0,
  ): void {
    this.latestClock = clock
      ? {
          white: clock.white,
          black: clock.black,
          moveTime: clock.moveTime,
          ticking: this.tickingClockColor(),
          updatedAt: performance.now() + delay * 10,
        }
      : undefined;
  }

  private appendRecordedClock(clock: { white: number; black: number }, mover: Color): void {
    const playback = this.recordedClockPlayback;
    const timeline = this.data.recordedClock;
    if (!playback || !timeline || timeline.positions.length !== this.data.steps.length - 1) return;
    const previous = timeline.positions[timeline.positions.length - 1];
    const position: RecordedClockPosition = {
      white: Math.max(0, Math.round(clock.white * 100)),
      black: Math.max(0, Math.round(clock.black * 100)),
    };
    const increment = timeline.delays.length > 1 ? (this.data.clock?.increment ?? 0) * 100 : 0;
    const delay = Math.max(0, previous[mover] + increment - position[mover]);
    playback.append(position, delay);
  }

  private readonly makeClockOpts: () => ClockOpts = () => ({
    onFlag: () => {
      if (
        game.playable(this.data) &&
        !(this.recordedClockPlayback && (this.replaying() || this.recordedClockPlayback.isPlaying()))
      ) {
        this.updateClockInput();
        this.socket.outoftime();
      }
    },
    bothPlayersHavePlayed: () => game.bothPlayersHavePlayed(this.data),
    hasGoneBerserk: this.hasGoneBerserk,
    alarmColor:
      this.data.simul || this.data.player.spectator || !this.data.pref.clockSound
        ? undefined
        : this.data.player.color,
  });

  private readonly tickingClockColor = (): Color | undefined =>
    game.playable(this.data) && (game.playedTurns(this.data) > 1 || this.data.clock?.running)
      ? this.data.game.player
      : undefined;

  private readonly setQuietMode = () => {
    const was = site.quietMode;
    const is = this.isPlaying();
    if (was !== is) {
      site.quietMode = is;
      $('body').toggleClass(
        'no-select',
        is && this.clock && this.clock.millisOf(this.data.player.color) <= 3e5,
      );
    }
  };

  question = (): (QuestionOpts & { key?: symbol }) | false => {
    const proposal = this.proposedMove;
    if (proposal) {
      const answer = (yes: boolean) => {
        if (this.proposedMove === proposal) this.submitMove(yes);
      };
      setTimeout(() => {
        if (this.proposedMove === proposal) this.voiceMove?.listenForResponse('submitMove', answer);
      });
      return {
        key: proposal.key,
        prompt: i18n.site.confirmMove,
        yes: { action: () => answer(true) },
        no: { action: () => answer(false), text: i18n.site.cancel },
      };
    } else if (this.data.player.proposingTakeback) {
      this.voiceMove?.listenForResponse('cancelTakeback', this.cancelTakebackPreventDraws);
      return {
        prompt: i18n.site.takebackPropositionSent,
        no: { action: this.cancelTakebackPreventDraws, text: i18n.site.cancel },
      };
    } else if (this.data.player.offeringDraw) return { prompt: i18n.site.drawOfferSent };
    else if (this.data.opponent.offeringDraw)
      return {
        prompt: i18n.site.yourOpponentOffersADraw,
        yes: { action: () => this.socket.send('draw-yes'), icon: licon.OneHalf },
        no: { action: () => this.socket.send('draw-no') },
      };
    else if (this.data.opponent.proposingTakeback)
      return {
        prompt: i18n.site.yourOpponentProposesATakeback,
        yes: { action: this.takebackYes, icon: licon.Back },
        no: { action: () => this.socket.send('takeback-no') },
      };
    else if (this.voiceMove) return this.voiceMove.question();
    else return false;
  };

  opponentRequest(req: 'takeback' | 'rematch' | 'draw', text: string): void {
    this.voiceMove?.listenForResponse(req, (v: boolean) =>
      this.socket.sendLoading(`${req}-${v ? 'yes' : 'no'}`),
    );
    notify(text);
  }

  private cancelPremove(): void {
    this.board.cancelPremove();
    this.nvui?.cancelPremove();
  }

  takebackYes = (): void => {
    this.socket.sendLoading('takeback-yes');
    this.cancelPremove();
  };

  resign = (v: boolean, immediately?: boolean): void => {
    if (v) {
      if (this.resignConfirm || !this.data.pref.confirmResign || immediately) {
        clearTimeout(this.resignConfirm);
        this.resignConfirm = undefined;
        this.socket.sendLoading('resign');
      } else {
        this.resignConfirm = setTimeout(() => this.resign(false), 3000);
      }
      this.redraw();
    } else if (this.resignConfirm) {
      clearTimeout(this.resignConfirm);
      this.resignConfirm = undefined;
      this.redraw();
    }
  };

  hasGoneBerserk = (color: Color): boolean => !!this.goneBerserk[color];

  goBerserk = (): void => {
    if (game.berserkableBy(this.data) && !this.hasGoneBerserk(this.data.player.color)) {
      this.socket.berserk();
      site.sound.play('berserk');
    }
  };

  setBerserk = (color: Color): void => {
    if (this.goneBerserk[color]) return;
    this.goneBerserk[color] = true;
    if (color !== this.data.player.color) site.sound.play('berserk');
    this.redraw();
    $(`<icon data-icon="${licon.Berserk}">`).appendTo($(`.game__meta .player.${color} .user-link`));
  };

  setLoading = (v: boolean, duration = 1500, onTimeout?: () => void): void => {
    clearTimeout(this.loadingTimeout);
    if (v) {
      this.loading = true;
      this.loadingTimeout = setTimeout(() => {
        if (onTimeout) return onTimeout();
        this.loading = false;
        this.redraw();
      }, duration);
      this.redraw();
    } else if (this.loading) {
      this.loading = false;
      this.redraw();
    }
  };

  setRedirecting = (): void => {
    this.redirecting = true;
    site.unload.expected = true;
    setTimeout(() => {
      this.redirecting = false;
      this.redraw();
    }, 2500);
    this.redraw();
  };

  submitMove = (v: boolean): void => {
    if (!this.toSubmit) return;

    const submit = this.toSubmit;
    this.toSubmit = undefined;
    this.setLoading(true, 300);

    if (v && this.actualSendMove(submit)) site.sound.play('confirmation');
    else {
      this.optimisticMoveId = undefined;
      this.jump(this.ply);
    }
  };

  private readonly onChange = () => {
    if (this.opts.onChange) setTimeout(() => this.opts.onChange(this.data), 150);
  };

  private goneTick?: number;
  setGone = (gone: number | boolean): void => {
    game.setGone(this.data, this.data.opponent.color, gone);
    clearTimeout(this.goneTick);
    if (Number(gone) > 1)
      this.goneTick = setTimeout(() => {
        const g = Number(this.opponentGone());
        if (g > 1) this.setGone(g - 1);
      }, 1000);
    this.redraw();
  };

  opponentGone = (): number | boolean => {
    const d = this.data;
    return (
      defined(d.opponent.isGone) &&
      d.opponent.isGone !== false &&
      !game.isPlayerTurn(d) &&
      game.playable(d) &&
      !game.abortable(d) &&
      d.opponent.isGone
    );
  };

  rematch(accept?: boolean): boolean {
    if (accept === undefined)
      return !!this.data.opponent.offeringRematch || !!this.data.player.offeringRematch;
    else if (accept) {
      if (this.data.game.rematch) location.href = gameRoute(this.data.game.rematch, this.data.opponent.color);
      if (!game.rematchable(this.data)) return false;
      if (!this.data.opponent.offeringRematch) this.data.player.offeringRematch = true;
      this.socket.send('rematch-yes');
    } else {
      if (!this.data.opponent.offeringRematch) return false;
      this.socket.send('rematch-no');
    }
    this.redraw();
    return true;
  }

  canOfferDraw = (): boolean =>
    !this.preventDrawOffer &&
    game.drawable(this.data) &&
    (this.data.player.lastDrawOfferAtPly || -99) < this.lastPly() - 20;

  cancelTakebackPreventDraws = (): void => {
    this.socket.sendLoading('takeback-no');
    clearTimeout(this.preventDrawOffer);
    this.preventDrawOffer = setTimeout(() => {
      this.preventDrawOffer = undefined;
      this.redraw();
    }, 4000);
  };

  offerDraw = (v: boolean, immediately?: boolean): void => {
    if (this.canOfferDraw()) {
      if (this.drawConfirm) {
        if (v) this.doOfferDraw();
        clearTimeout(this.drawConfirm);
        this.drawConfirm = undefined;
      } else if (v) {
        if (this.data.pref.confirmResign && !immediately)
          this.drawConfirm = setTimeout(() => {
            this.offerDraw(false);
          }, 3000);
        else this.doOfferDraw();
      }
    }
    this.redraw();
  };

  private readonly doOfferDraw = () => {
    this.data.player.lastDrawOfferAtPly = this.lastPly();
    this.socket.sendLoading('draw-yes');
  };

  private banqiSearch?: AbortController;
  private banqiBotPly?: number;

  private readonly reconcileBanqiBot = (): void => {
    const d = this.data;
    if (
      d.game.variant.key !== 'banqi' ||
      !d.opponent.ai ||
      !this.isPlaying() ||
      d.game.player === d.player.color ||
      !game.playable(d)
    ) {
      this.banqiSearch?.abort();
      this.banqiBotPly = undefined;
      return;
    }
    const ply = this.lastPly();
    if (this.banqiBotPly === ply) return;
    this.banqiSearch?.abort();
    const search = (this.banqiSearch = new AbortController());
    this.banqiBotPly = ply;
    const level = d.opponent.ai;
    const replyDelay = new Promise<void>(resolve => setTimeout(resolve, 1000 + Math.random() * 1000));
    void import('lib/game/banqi')
      .then(async ({ searchBanqi }) => {
        const { move } = await searchBanqi(
          d.steps.map(step => step.fen),
          level,
          search.signal,
          window.crypto.getRandomValues(new Uint32Array(1))[0],
        );
        await replyDelay;
        if (search.signal.aborted || this.lastPly() !== ply || !move) return;
        const response = await fetch(`/round/${d.game.id}${d.player.id}/banqi-computer/${ply}/${move}`, {
          method: 'POST',
          signal: search.signal,
        });
        if (!response.ok && response.status !== 409) throw Error(String(response.status));
        // The accepted move is delivered through the normal round socket.
        setTimeout(() => {
          if (!search.signal.aborted && this.lastPly() === ply) this.socket.reload();
        }, 2000);
      })
      .catch(error => {
        if (search.signal.aborted) return;
        console.error('Banqi computer turn', error);
        this.banqiBotPly = undefined;
        setTimeout(() => {
          if (!search.signal.aborted && this.lastPly() === ply) this.socket.reload();
        }, 2000);
      });
  };

  setBoard = (cg: BoardView): void => {
    this.board = cg;
    this.reconcileBanqiBot();
    cg.onDestroy(() => this.banqiSearch?.abort());
    const up = {
      fen: this.stepAt(this.ply).fen,
      canMove: this.canMove(),
      board: cg,
    };
    const redrawBoard = () => cg.redraw();
    pubsub.on('board.change', redrawBoard);
    cg.onDestroy(() => pubsub.off('board.change', redrawBoard));
    if (!this.isPlaying()) return;
    if (this.data.pref.keyboardMove) {
      if (!this.keyboardMove) this.keyboardMove = makeKeyboardMove(this);
      this.keyboardMove.update(up);
    }
    if (this.data.pref.voiceMove) {
      if (this.voiceMove) this.voiceMove.update(up);
      else this.voiceMove = makeVoiceMove(this, up);
    }
    if (this.keyboardMove || this.voiceMove) requestAnimationFrame(() => this.redraw());
  };

  stepAt = (ply: Ply): Step => util.plyStep(this.data, ply);

  pendingStep = (): Step | undefined => {
    const submit = this.toSubmit;
    if (!submit) return undefined;
    return {
      ply: this.ply + 1,
      fen: positionToFen(this.board.position(), this.board.getDefinition()),
      san: submit.u,
      uci: submit.u,
    };
  };

  speakClock = (): void => {
    this.clock?.speak();
  };

  blindfold = (v?: boolean): boolean => {
    this.data.player.blindfold ??= false;
    if (v === undefined || v === this.data.player.blindfold) return this.data.player.blindfold ?? false;
    this.blindfoldStorage.set(v);
    this.data.player.blindfold = v;
    this.socket.send(`blindfold-${v ? 'yes' : 'no'}`);
    this.redraw();
    return v;
  };

  onTimeTrouble = (t: boolean): void => {
    if (this.data.player.spectator) return;
    site.powertip.forcePlacementHook = t ? (el: HTMLElement) => el.closest('.crosstable') && 's' : undefined;
  };

  yeet = (): void => {
    if (!this.data.player.spectator) this.doYeet();
  };

  private readonly doYeet = memoize(() => {
    this.board.setInteraction({ mode: 'display' });
    site.asset.loadEsm('round.yeet');
  });

  private googlyEyes?: () => BoardMark[];

  googlyEyesStart: () => void = memoize(async () => {
    const redraw = () => this.googlyEyes && this.board.setMarks(this.googlyEyes(), 'annotation');
    const { makeGooglyShapes }: any = await site.asset.loadEsm('bits.googlyHorsey', {
      init: { board: this.board, redraw },
    });
    this.googlyEyes = makeGooglyShapes;
    redraw();
  });

  private readonly delayedInit = () =>
    requestIdleCallbackSafe(
      () => {
        const d = this.data;
        if (this.isPlaying()) {
          if (!d.simul) blur.init(d.steps.length > 2);

          title.init();
          this.setTitle();

          if (!this.nvui && d.clock && !d.opponent.ai && !this.isSimulHost() && !d.local)
            window.addEventListener('beforeunload', e => {
              if (site.unload.expected || !this.isPlaying()) return;
              this.socket.send('bye2');
              e.preventDefault();
            });

          if (!this.nvui && d.pref.submitMove) {
            site.mousetrap
              .bind('esc', () => {
                this.submitMove(false);
                this.board.cancelInput();
              })
              .bind('return', () => this.submitMove(true));
          }
          cevalSub.subscribe(this);
        }

        if (!this.nvui) keyboardInit(this);
        if (this.isPlaying() && d.steps.length === 1) {
          this.blindfold(this.blindfoldStorage.get());
        }
        if (!d.local && d.game.speed !== 'correspondence') wakeLock.request();
      },

      800,
    );
}
