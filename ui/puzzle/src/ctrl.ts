import {
  recordedPosition,
  xiangqiMoveDuration,
  type BoardView,
  type BoardPosition,
  type BoardPresentation,
  type BoardMark,
  type BoardTransition,
} from '@lixiangqi/board';
import { playXiangqiTransitionSound, requestXiangqi, XiangqiRequestError, type RulesState } from 'xiangqi';

import { prop, type Prop, propWithEffect, type Toggle, toggle, requestIdleCallbackSafe, myUserId } from 'lib';
import { type Deferred, defer } from 'lib/async';
import { makeBoardResizable, websiteBoardPresentation, xiangqiPosition, xiangqiPlay } from 'lib/board';
import type { PikafishStatus } from 'lib/ceval/engines/pikafishBrowser';
import { puzzleGlyphs } from 'lib/game/glyphs';
import { MoveLookup } from 'lib/nvui/moveLookup';
import { pubsub } from 'lib/pubsub';
import { type StoredProp, storedBooleanProp, storedBooleanPropWithEffect, storage } from 'lib/storage';
import { trafficActivity, trafficAttemptId, trackTraffic } from 'lib/traffic';
import { makeTree, treeOps, treePath, type TreeWrapper } from 'lib/tree';
import { last } from 'lib/tree/ops';
import type { TreeNode, TreePath } from 'lib/tree/types';
import { alert, confirm } from 'lib/view';
import { toggleZenMode } from 'lib/view/zen';
import { HttpError } from 'lib/xhr';

import { evaluateAlternative, type AlternativeResult } from './alternative';
import { evaluationPercent } from './evaluationProgress';
import { FeedbackProgress } from './feedbackProgress';
import type {
  PuzzleOpts,
  PuzzleData,
  ThemeKey,
  ReplayEnd,
  PuzzleRound,
  PuzzleResult,
  XiangqiMoveTest,
} from './interfaces';
import keyboard from './keyboard';
import PuzzleSession from './session';
import {
  PuzzleSolutions,
  defenderDelay,
  puzzleMateDeadlineMs,
  puzzleReplyMs,
  solveFeedback,
} from './solutions';
import PuzzleStreak from './streak';
import { parsePuzzleVariant } from './variant';
import * as xhr from './xhr';
import {
  buildXiangqiTree,
  buildSolutionTree,
  makeXiangqiNode,
  nextXiangqiMove,
  replaySolutionBranch,
  splitXiangqiUci,
  type XiangqiPuzzleNode,
} from './xiangqi';
import {
  isEfficientMate,
  makeObjective,
  terminalDecision,
  type PuzzleObjective,
  type PuzzleFailure,
  type PuzzleDecision,
} from './xiangqiAdjudication';
import XiangqiPuzzleEngine from './xiangqiPuzzleEngine';

interface XiangqiMoveResponse extends RulesState {
  notation: string;
  chineseNotation: string;
}

interface MoveFeedback {
  glyph: keyof typeof puzzleGlyphs;
  move: string;
  allowance?: { total: number; left: number };
}

type PuzzleGround = BoardView;
type WithGround = <A>(f: (ground: PuzzleGround) => A) => A | undefined;

export default class PuzzleCtrl {
  private trafficAttempt = trafficAttemptId();
  private trafficStarted = false;
  private solveStartedAt?: number;
  private solveElapsed = 0;
  data: PuzzleData;
  next: Deferred<PuzzleData | ReplayEnd> = defer<PuzzleData>();
  tree: TreeWrapper;
  autoNext: StoredProp<boolean>;
  rated: StoredProp<boolean>;
  ground: Prop<PuzzleGround> = prop<PuzzleGround | undefined>(undefined) as Prop<PuzzleGround>;
  streak?: PuzzleStreak;
  streakFailStorage = storage.make('puzzle.streak.fail');
  session: PuzzleSession;
  menu: Toggle;
  flipped = toggle(false);
  googlyEyes?: () => BoardMark[];
  keyboardHelp: Prop<boolean>;
  path: TreePath;
  node: TreeNode;
  nodeList: TreeNode[];
  mainline: TreeNode[];
  initialPath: TreePath;
  initialNode: TreeNode;
  pov: Color;
  mode: 'play' | 'view' | 'try';
  round?: PuzzleRound;
  resultSent: boolean;
  private pendingResult?: { win: boolean; post: ReturnType<typeof xhr.completion> };
  private saving = false;
  private nextAfterSave = false;
  lastFeedback: 'init' | 'fail' | 'win' | 'good' | 'retry';
  completed = false;
  showHint = toggle(false);
  hintHasBeenShown = toggle(false);
  voted?: boolean;
  autoScrollRequested: boolean;
  autoScrollNow: boolean;
  isDaily: boolean;
  blindfolded: StoredProp<boolean>;
  moveAnnotations: StoredProp<boolean>;
  cgVersion = 1;
  private xiangqiBusy = false;
  viewingSolution = false;
  private solutionAbort?: AbortController;
  solutionBranchesUnavailable = false;
  private readonly alternatives = new Map<string, AlternativeResult & { bestMove: boolean }>();
  private readonly replayedMoves = new Map<string, XiangqiMoveResponse>();
  xiangqiEvaluating = false;
  moveEvaluationDepth?: number;
  moveEvaluationPercent = 0;
  readonly feedbackProgress = new FeedbackProgress(() => this.redraw());
  private previousFeedback?: MoveFeedback;
  private preview?: { position: BoardPosition; id: string; key: string; evaluating?: string };
  xiangqiFailure?: PuzzleFailure;
  xiangqiBestMove = true;
  solvedMoves = 0;
  xiangqiEngineError = false;
  engineStatus: PikafishStatus = { state: 'loading' };
  private xiangqiObjective?: PuzzleObjective;
  private xiangqiAllowance = 0;
  solutions: PuzzleSolutions;
  private readonly xiangqiHints = new Map<string, string>();
  private xiangqiPlayerMoveAt = 0;
  private xiangqiFailedPath?: TreePath;
  xiangqiFailureDetail?: { needed: number; remaining: number };
  private xiangqiEngine?: XiangqiPuzzleEngine;
  private xiangqiGeneration = 0;
  private xiangqiReplyPending = false;
  xiangqiRetry?: () => void;

  constructor(
    readonly opts: PuzzleOpts,
    readonly redraw: Redraw,
  ) {
    this.pref = opts.pref;
    this.allThemes = opts.themes && {
      dynamic: opts.themes.dynamic.split(' '),
      static: new Set(opts.themes.static.split(' ')),
    };
    this.rated = storedBooleanPropWithEffect('puzzle.rated', true, this.redraw);
    this.autoNext = storedBooleanProp(
      `puzzle.autoNext${opts.data.streak ? '.streak' : ''}`,
      !!opts.data.streak,
    );
    this.blindfolded = storedBooleanProp(`puzzle.${myUserId() || 'anon'}.blindfolded`, false);
    this.moveAnnotations = storedBooleanPropWithEffect(
      `puzzle.${myUserId() || 'anon'}.moveAnnotations`,
      true,
      this.setAutoShapes,
    );
    this.streak = opts.data.streak ? new PuzzleStreak(opts.data) : undefined;
    if (this.streak) {
      opts.data = { ...opts.data, ...this.streak.data.current };
      this.streakFailStorage.listen(_ => this.failStreak(this.streak!));
    }
    this.session = new PuzzleSession(opts.data.angle.key, myUserId(), !!opts.data.streak);
    this.menu = toggle(false, redraw);

    this.initiate(opts.data);
    this.keyboardHelp = propWithEffect(location.hash === '#keyboard', this.redraw);
    keyboard(this);

    // If the page loads while being hidden (like when changing settings),
    // chessground is not displayed, and the first move is not fully applied.
    // Make sure chessground is fully shown when the page goes back to being visible.
    document.addEventListener('visibilitychange', () => {
      const now = performance.now();
      if (this.solveStartedAt !== undefined) this.solveElapsed += now - this.solveStartedAt;
      this.solveStartedAt = document.hidden || this.resultSent ? undefined : now;
      requestIdleCallbackSafe(() => this.jump(this.path), 500);
    });

    pubsub.on('zen', toggleZenMode);
    window.addEventListener('pagehide', () => {
      this.cancelXiangqiWork();
      this.xiangqiEngine?.destroy();
      this.xiangqiEngine = undefined;
      this.engineStatus = { state: 'loading' };
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) void this.prepareXiangqiEngine();
    });
    $('body').addClass('playing'); // for zen
    $('#zentog').on('click', () => pubsub.emit('zen'));
    (window as any).lichess.puzzle = {
      playUci: (uci: string) => this.playUci(uci),
    };
    (window as any).lichess.chessground = this.ground;
    void this.prepareXiangqiEngine();
  }

  engineReady = (): boolean => ['ready', 'computing'].includes(this.engineStatus.state);

  private readonly getXiangqiEngine = (): XiangqiPuzzleEngine =>
    (this.xiangqiEngine ??= new XiangqiPuzzleEngine(undefined, status => {
      const wasReady = this.engineReady();
      const wasDownloading = this.feedbackProgress.visible?.state === 'downloading';
      this.engineStatus = status;
      this.feedbackProgress.engine(status);
      const readinessChanged = wasReady !== this.engineReady();
      if (readinessChanged) this.withGround(this.showGround);
      if (readinessChanged || status.state === 'error' || (wasDownloading && status.state !== 'downloading'))
        this.redraw();
    }));

  private readonly prepareXiangqiEngine = async (): Promise<void> => {
    this.feedbackProgress.clear();
    this.engineStatus = { state: 'loading' };
    this.withGround(this.showGround);
    this.redraw();
    const engine = this.getXiangqiEngine();
    try {
      await engine.prepare(this.xiangqiObjective?.mate ? this.xiangqiAllowance - 1 : undefined);
      if (engine !== this.xiangqiEngine) return;
      this.engineStatus = { state: 'ready' };
    } catch (error) {
      if (engine !== this.xiangqiEngine) return;
      console.error(error);
      this.engineStatus = { state: 'error', error: String(error) };
    }
    this.feedbackProgress.engine(this.engineStatus);
    this.withGround(this.showGround);
    this.redraw();
  };

  private readonly loadSound = (name: string, volume?: number) => {
    site.sound.load(name);
    return () => site.sound.play(name, volume);
  };
  sound = {
    good: this.loadSound('puzzleStormGood', 0.7),
    end: this.loadSound('puzzleStormEnd', 1),
  };

  setPath = (path: TreePath): void => {
    if (this.path !== path) this.cancelNotation();
    this.path = path;
    this.nodeList = this.tree.getNodeList(path);
    this.node = treeOps.last(this.nodeList)!;
    this.mainline = treeOps.mainlineNodeList(this.tree.root);
    this.showHint(false);
  };

  setBoard = (cg: PuzzleGround): void => {
    this.ground(cg);
    makeBoardResizable(cg);
    this.showGround(cg);
    requestAnimationFrame(() => this.redraw());
    pubsub.on('board.change', () => {
      this.withGround(g => {
        g.redraw();
      });
      this.setAutoShapes();
    });

    this.googlyEyesAuto();
  };

  googlyEyesStart: () => void = () => {
    if (!this.googlyEyes)
      this.withGround(cg => {
        site.asset
          .loadEsm('bits.googlyHorsey', {
            init: { board: cg, redraw: this.setAutoShapes },
          })
          .then(({ makeGooglyShapes }: { makeGooglyShapes: () => BoardMark[] }) => {
            this.googlyEyes = makeGooglyShapes;
            this.setAutoShapes();
          });
      });
  };

  private readonly googlyEyesAuto = () => {
    if (this.isDaily && new Date().getMonth() === 3 && new Date().getDate() === 1) this.googlyEyesStart();
  };

  pref: PuzzleOpts['pref'];

  withGround: WithGround = f => {
    const g = this.ground();
    return g ? f(g) : undefined;
  };

  initiate = (fromData: PuzzleData): void => {
    this.solveElapsed = 0;
    this.solveStartedAt = document.hidden ? undefined : performance.now();
    this.trafficAttempt = trafficAttemptId();
    this.trafficStarted = false;
    trafficActivity('puzzle.solve', this.trafficAttempt, { theme: fromData.angle.key });
    trackTraffic('puzzle.presented', {}, {}, this.trafficAttempt);
    this.cancelXiangqiWork();
    this.xiangqiObjective = undefined;
    this.viewingSolution = false;
    this.alternatives.clear();
    this.replayedMoves.clear();
    this.xiangqiFailure = undefined;
    this.xiangqiBestMove = true;
    this.solvedMoves = 0;
    this.xiangqiEngineError = false;
    this.data = fromData;
    parsePuzzleVariant(fromData.variant);
    this.solutions = new PuzzleSolutions(fromData.puzzle.playback.solutions);
    this.xiangqiHints.clear();
    this.xiangqiFailedPath = undefined;
    this.xiangqiFailureDetail = undefined;
    this.tree = makeTree(buildXiangqiTree(this.data));
    const initialPath = treePath.fromNodeList(treeOps.mainlineNodeList(this.tree.root));
    this.mode = 'play';
    this.next = defer();
    this.round = undefined;
    this.resultSent = false;
    this.pendingResult = undefined;
    this.nextAfterSave = false;
    this.lastFeedback = 'init';
    this.initialPath = initialPath;
    this.initialNode = this.tree.nodeAtPath(initialPath);
    this.xiangqiObjective = makeObjective(
      this.initialNode.fen,
      this.data.puzzle.playback.solutions[0],
      this.data.puzzle.playback,
      this.data.puzzle.solutionStates,
    );
    this.xiangqiAllowance = this.xiangqiObjective.allowance;
    this.pov = (this.initialNode as XiangqiPuzzleNode).state.turn === 'black' ? 'black' : 'white';
    this.isDaily = !!this.data.isDaily;
    this.hintHasBeenShown(false);
    this.completed = false;
    this.voted = undefined;

    const setupPath = site.blindMode ? initialPath : treePath.init(initialPath);
    this.setPath(setupPath);
    const generation = this.xiangqiGeneration;
    setTimeout(
      () => {
        // A player who can already move may have submitted the first answer
        // before the setup animation ends. Never rewind an active attempt.
        if (generation !== this.xiangqiGeneration || this.path !== setupPath || this.xiangqiBusy) return;
        this.jump(initialPath);
        this.redraw();
      },
      this.opts.pref.animation.duration > 0 ? 500 : 0,
    );

    this.withGround(g => {
      g.select();
      g.setMarks([], 'annotation');
      g.setMarks([]);
      this.showGround(g);
    });
  };

  private readonly playXiangqiSound = (
    fromPath: TreePath,
    toPath: TreePath,
    confirmationId?: string,
  ): void => {
    if (this.path === toPath)
      this.withGround(board =>
        playXiangqiTransitionSound(board, this.tree, fromPath, toPath, confirmationId),
      );
  };

  private get moveDuration(): number {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 0
      : xiangqiMoveDuration(this.pref.animation.duration);
  }

  // Source-game history is navigable, but only review mode may play from it.
  private readonly canPlayAt = (path: TreePath): boolean =>
    this.mode === 'view' || treePath.contains(path, this.initialPath);

  private get currentState(): RulesState {
    return this.path === this.initialPath && this.data.puzzle.state
      ? this.data.puzzle.state
      : (this.node as XiangqiPuzzleNode).state;
  }

  boardSetup = (): {
    position: BoardPosition;
    presentation: BoardPresentation;
    legalMoves: readonly string[];
    canMove: boolean;
  } => {
    const node = this.node as XiangqiPuzzleNode;
    const state = this.currentState;
    const color: Color = state.turn === 'black' ? 'black' : 'white';
    const canMove =
      this.canPlayAt(this.path) &&
      this.engineReady() &&
      !this.xiangqiBusy &&
      !this.viewingSolution &&
      (this.mode === 'view' || (!this.xiangqiFailure && !this.xiangqiReplyPending && color === this.pov));
    const orientation = this.flipped() ? (this.pov === 'white' ? 'black' : 'white') : this.pov;
    return {
      position: this.preview?.position ?? xiangqiPosition(state.fen, node.uci, state.check),
      presentation: websiteBoardPresentation(
        {
          animationDuration: this.pref.animation.duration,
          moveEvent: this.pref.moveEvent,
          highlight: this.pref.highlight,
        },
        'practice',
        orientation === 'white' ? 'red' : 'black',
      ),
      legalMoves: canMove ? state.legalMoves : [],
      canMove,
    };
  };

  showGround = (g: PuzzleGround, transition: BoardTransition = { kind: 'jump' }): void => {
    const setup = this.boardSetup();
    g.setPresentation(setup.presentation);
    g.display(setup.position, transition);
    g.setInteraction(
      xiangqiPlay(g, setup.position.active, setup.legalMoves, this.userXiangqiMove, this.pref, setup.canMove),
    );
    // Keep the in-flight glyph mounted until adjudication replaces it.
    if (transition.kind !== 'confirmation') this.setAutoShapes();
  };

  playUci = (uci: string): void => {
    if (!this.xiangqiReplyPending) void this.playXiangqiUciAt(this.path, uci);
  };

  playUciList = (uciList: string[]): void => uciList.forEach(this.playUci);

  private readonly lookup = new MoveLookup();

  get resolvingNotation(): boolean {
    return this.lookup.pending;
  }

  private cancelNotation(): void {
    this.lookup.cancel();
    this.notationError = undefined;
  }

  notationError?: string;

  async submitNotation(notation: string): Promise<void> {
    if (this.resolvingNotation || !this.boardSetup().canMove) return;
    const { tree, path, mode, xiangqiGeneration } = this;
    const current = () =>
      tree === this.tree &&
      path === this.path &&
      mode === this.mode &&
      xiangqiGeneration === this.xiangqiGeneration;
    this.notationError = undefined;
    let move = notation.toLowerCase();
    if (!splitXiangqiUci(move)) {
      try {
        const pending = this.lookup.resolve(tree.positionAt(path), notation);
        this.redraw();
        const resolved = await pending;
        if (!resolved) return;
        move = resolved;
      } catch (error) {
        if (current())
          this.notationError =
            error instanceof XiangqiRequestError && error.status < 500
              ? i18n.nvui.invalidMove
              : i18n.puzzle.tryAgain;
        return;
      } finally {
        this.redraw();
      }
    }
    if (!current()) return;
    const setup = this.boardSetup();
    if (!setup.canMove) return;
    if (setup.legalMoves.includes(move)) this.userXiangqiMove(move);
    else this.notationError = i18n.nvui.invalidMove;
    this.redraw();
  }

  userXiangqiMove = (uci: string): void => {
    if (!this.canPlayAt(this.path)) return;
    this.cancelNotation();
    if (!this.trafficStarted && (this.mode === 'play' || this.mode === 'try')) {
      this.trafficStarted = true;
      trackTraffic('puzzle.started', {}, {}, this.trafficAttempt);
    }
    if (!this.xiangqiBusy && !this.xiangqiReplyPending) void this.playXiangqiUciAt(this.path, uci);
  };

  private readonly cancelXiangqiWork = (): void => {
    this.cancelNotation();
    const preview = this.preview;
    const evaluating = this.xiangqiEvaluating;
    const awaitingReply = this.xiangqiReplyPending;
    this.preview = undefined;
    this.feedbackProgress.clear();
    this.previousFeedback = undefined;
    this.solutionAbort?.abort();
    this.solutionAbort = undefined;
    this.solutionBranchesUnavailable = false;
    this.xiangqiGeneration++;
    this.xiangqiEngine?.stop();
    this.xiangqiBusy = false;
    this.xiangqiEvaluating = false;
    this.moveEvaluationDepth = undefined;
    this.xiangqiReplyPending = false;
    this.xiangqiRetry = undefined;
    if (preview) this.withGround(g => this.showGround(g, { kind: 'correction' }));
    else if (awaitingReply || (evaluating && (this.node as XiangqiPuzzleNode).attempt)) {
      // A restored browser tab must return to a playable solver turn even
      // when the rules response had already arrived before the interruption.
      const solver = (this.node as XiangqiPuzzleNode).attempt ? this.path : treePath.init(this.path);
      this.xiangqiFailedPath = undefined;
      this.lastFeedback = 'init';
      this.jump(treePath.init(solver), 'correction');
    } else if (evaluating) this.setAutoShapes();
  };

  private readonly playXiangqiUciAt = async (
    path: TreePath,
    uci: string,
    failure?: Extract<PuzzleDecision, { result: 'fail' }>,
    prepared?: PromiseSettledResult<XiangqiMoveResponse>,
  ): Promise<void> => {
    if (
      path !== this.path ||
      !this.canPlayAt(path) ||
      !this.engineReady() ||
      this.xiangqiBusy ||
      this.viewingSolution ||
      (this.mode !== 'view' && this.xiangqiFailure)
    )
      return;
    this.xiangqiBusy = true;
    this.xiangqiEngineError = false;
    this.xiangqiRetry = undefined;
    const generation = this.xiangqiGeneration;
    const mode = this.mode;
    const parent = this.node;
    const solverMove = (treePath.size(path) - treePath.size(this.initialPath)) % 2 === 0;
    if (solverMove) {
      this.xiangqiPlayerMoveAt = performance.now();
      // Feedback belongs to this attempt, not the previously accepted move.
      if (mode !== 'view') {
        this.previousFeedback = this.lastFeedback === 'good' ? this.moveFeedback : undefined;
        this.lastFeedback = 'init';
      }
    }
    try {
      if (prepared?.status === 'rejected') throw prepared.reason;
      const state =
        prepared?.value ?? (await this.xiangqiStateAfter(path, uci, solverMove && mode !== 'view'));
      if (generation !== this.xiangqiGeneration || this.path !== path || this.mode !== mode) return;
      // Retain the referee's position by full history even if the search
      // expires. A practice retry can still require a fresh evaluation.
      if (this.preview) this.replayedMoves.set(this.preview.key, state);
      this.addNode(makeXiangqiNode(state, uci, state.notation), path);
      const playedNode = this.node as XiangqiPuzzleNode;
      playedNode.notation = state.notation;
      playedNode.chineseNotation = state.chineseNotation;
      if (failure) this.revealXiangqiFailure(failure, parent, true);
      else await this.adjudicateXiangqi();
    } catch (error) {
      if (generation !== this.xiangqiGeneration) return;
      console.error(error);
      this.preview = undefined;
      if (this.mode === mode) this.jump(path, 'correction');
      this.xiangqiReplyPending = false;
      this.xiangqiEngineError = true;
      this.feedbackProgress.clear();
      this.previousFeedback = undefined;
      this.xiangqiRetry = () => {
        if (generation === this.xiangqiGeneration && this.mode === mode) {
          this.jump(path);
          void this.playXiangqiUciAt(path, uci, failure);
        }
      };
    } finally {
      if (generation === this.xiangqiGeneration) {
        this.preview = undefined;
        this.xiangqiBusy = false;
        this.xiangqiEvaluating = false;
        this.moveEvaluationDepth = undefined;
        this.withGround(this.showGround);
        this.redraw();
      }
    }
  };

  private xiangqiStateAfter(
    path: TreePath,
    uci: string,
    solverMove = false,
  ): XiangqiMoveResponse | Promise<XiangqiMoveResponse> {
    const nodes = path === this.path ? this.nodeList : this.tree.getNodeList(path);
    const moves = nodes.slice(1).map(node => node.uci!);
    if (treePath.contains(path, this.initialPath)) {
      const played = moves.slice(treePath.size(this.initialPath));
      const line = [...played, uci];
      const key = line.join(' ');
      const known =
        this.publishedMove(played, nodes[nodes.length - 1].fen, uci) ?? this.replayedMoves.get(key);
      if (known) return known;
      // A gesture may have already moved the local piece. Displaying that
      // same placement preserves its travel and also covers keyboard input.
      if (solverMove && this.currentState.legalMoves.includes(uci)) {
        const before = xiangqiPosition(this.currentState.fen);
        const evaluating = !this.solutions.at(line) && !this.alternatives.has(key);
        const id = `puzzle-${this.xiangqiGeneration}-${key}`;
        this.preview = {
          position: recordedPosition(before, uci, before.active === 'red' ? 'black' : 'red'),
          id,
          key,
          evaluating: evaluating ? uci : undefined,
        };
        this.showHint(false);
        if (evaluating) this.feedbackProgress.update({ state: 'evaluating', depth: 0, percent: 0 });
        this.withGround(g => this.showGround(g, { kind: 'optimistic', id, effects: [] }));
      }
    }
    return requestXiangqi<XiangqiMoveResponse>('/api/analysis/move', {
      initialFen: this.tree.root.fen,
      moves,
      move: uci,
      ruleset: this.data.game.ruleset,
    });
  }

  private publishedMove(played: string[], fen: string, uci: string): XiangqiMoveResponse | undefined {
    const { playback, solutionStates, solutionLabels } = this.data.puzzle;
    const line = playback.solutions[0],
      i = played.length;
    if (line[i] !== uci || !played.every((move, ply) => line[ply] === move) || solutionStates[i]?.fen !== fen)
      return;
    const after = solutionStates[i + 1],
      label = solutionLabels?.[i];
    return (
      after && { ...after, notation: label?.notation ?? uci, chineseNotation: label?.chineseNotation ?? uci }
    );
  }

  private readonly adjudicateXiangqi = async (): Promise<void> => {
    if (this.mode === 'view' || !treePath.contains(this.path, this.initialPath)) return;
    const played = this.nodeList.slice(treePath.size(this.initialPath) + 1).map(node => node.uci!);
    const node = this.node as XiangqiPuzzleNode;
    const { state } = node;
    const stored = this.solutions.at(played);
    const playerMoved = played.length % 2 === 1;
    const used = Math.ceil(played.length / 2);
    if (playerMoved) {
      // The preceding solver node owns the path's allowance, including after
      // Retry. A rejected first deviation never opens the meter.
      const previous = this.nodeList[this.nodeList.length - 3] as XiangqiPuzzleNode | undefined;
      node.attempt = {
        published: !!stored?.published,
        used,
        searched: false,
        allowanceActive: !!previous?.attempt?.allowanceActive,
      };
    }
    const terminal = terminalDecision(
      state,
      this.pov === 'white' ? 'red' : 'black',
      used,
      this.xiangqiAllowance,
    );
    if (terminal) {
      if (terminal.result === 'fail')
        this.revealXiangqiFailure(
          terminal,
          playerMoved ? this.node : this.tree.nodeAtPath(treePath.init(this.path)),
          !playerMoved,
        );
      else {
        this.node.puzzle = 'win';
        this.applyProgress('win');
      }
      return;
    }
    if (stored && !this.alternatives.has(played.join(' '))) {
      this.xiangqiFailure = undefined;
      if (stored.complete) {
        this.node.puzzle = 'win';
        this.applyProgress('win');
      } else if (playerMoved) {
        this.xiangqiBestMove = true;
        this.node.puzzle = 'good';
        this.applyProgress({ uci: this.solutions.next(played)!, path: this.path });
      }
      return;
    }
    // Opponent moves are already selected by the adjudication search. Only terminal
    // replies require another decision; the next player move will be evaluated.
    if (!playerMoved && state.gameResult === '*') return;
    const generation = this.xiangqiGeneration;
    const path = this.path;
    const mode = this.mode;
    const current = () => generation === this.xiangqiGeneration && path === this.path && mode === this.mode;
    this.xiangqiEvaluating = true;
    const engine = this.getXiangqiEngine();
    const objective = this.xiangqiObjective!;
    const key = played.join(' ');
    let alternative = this.alternatives.get(key);
    if (!alternative) {
      node.attempt!.searched = true;
      this.moveEvaluationDepth = 0;
      this.moveEvaluationPercent = 0;
      this.feedbackProgress.update({ state: 'evaluating', depth: 0, percent: 0 });
      this.setAutoShapes();
      this.redraw();
      const result = await evaluateAlternative(
        engine,
        objective,
        state,
        used,
        {
          initialFen: this.tree.root.fen,
          moves: this.nodeList.slice(1).map(node => node.uci!),
          ruleset: this.data.game.ruleset,
        },
        current,
        analysis => {
          if (!current()) return;
          const depth = Math.max(this.moveEvaluationDepth ?? 0, analysis.depth);
          const budget =
            objective.mate && this.data.game.ruleset === 'unrestricted-v1' && used < objective.allowance
              ? puzzleMateDeadlineMs
              : puzzleReplyMs;
          const percent = Math.max(this.moveEvaluationPercent, evaluationPercent(analysis.timeMs, budget));
          if (depth === this.moveEvaluationDepth && percent === this.moveEvaluationPercent) return;
          this.moveEvaluationDepth = depth;
          this.moveEvaluationPercent = percent;
          this.feedbackProgress.update({ state: 'evaluating', depth, percent });
        },
        this.xiangqiPlayerMoveAt,
      );
      if (!result || !current()) return;
      // A fast search can finish before the defender replies. Don't start a
      // progress message in that gap, or drop one that's already on screen.
      if (!this.feedbackProgress.visible) this.feedbackProgress.clear();
      this.moveEvaluationDepth = undefined;
      const reply = result.evaluation.bestMove;
      if (!reply || !state.legalMoves.includes(reply)) throw new Error('Pikafish returned no legal reply');
      alternative = {
        ...result,
        bestMove:
          !!result.continuation &&
          isEfficientMate(
            (this.solutions.at(played.slice(0, -1))?.remaining ?? Infinity) - 1,
            result.evaluation.score,
            objective.player,
          ),
      };
      // Keep verified board states by full history. Only accepted mates may
      // supply later moves. An inconclusive miss must be searchable on retry.
      const prefix = [...played];
      for (const step of result.evaluation.replayed ?? []) {
        prefix.push(step.move);
        this.replayedMoves.set(prefix.join(' '), {
          ...step.state,
          notation: step.notation ?? step.move,
          chineseNotation: step.chineseNotation ?? step.move,
        });
        if (!result.continuation) break;
      }
      if (!result.exhausted) this.alternatives.set(key, alternative);
    }
    const { evaluation, continuation, decision } = alternative;
    if (decision.result === 'continue') {
      const reply = continuation?.moves[0] ?? evaluation?.bestMove;
      if (!reply || !state.legalMoves.includes(reply)) throw new Error('Pikafish returned no legal reply');
      this.xiangqiFailure = undefined;
      this.xiangqiBestMove = alternative.bestMove;
      if (!alternative.bestMove) node.attempt!.allowanceActive = true;
      if (continuation) this.solutions.add([...played, ...continuation.moves]);
      const recommendation = evaluation?.lines[0]?.pvMoves[1];
      if (recommendation) this.xiangqiHints.set([...played, reply].join(' '), recommendation);
      this.node.puzzle = 'good';
      this.applyProgress({ uci: reply, path });
    } else if (decision.result === 'fail') {
      const reply = evaluation?.bestMove;
      if (!reply || !state.legalMoves.includes(reply)) throw new Error('Pikafish returned no legal defense');
      this.xiangqiFailedPath = treePath.init(path);
      this.queueXiangqiReply({ uci: reply, path }, decision, alternative.exhausted);
    } else {
      this.node.puzzle = 'win';
      this.applyProgress('win');
    }
  };

  nextSolutionMove = (): string | undefined => {
    const played = this.nodeList.slice(treePath.size(this.initialPath) + 1).map(node => node.uci!);
    return this.solutions.next(played) ?? this.xiangqiHints.get(played.join(' '));
  };

  private readonly revealXiangqiFailure = (
    decision: Extract<PuzzleDecision, { result: 'fail' }>,
    culprit: TreeNode,
    afterReply: boolean,
  ): void => {
    const generation = this.xiangqiGeneration;
    const path = this.path;
    const mode = this.mode;
    const reveal = () => {
      if (generation !== this.xiangqiGeneration || this.path !== path || this.mode !== mode) return;
      this.xiangqiReplyPending = false;
      culprit.puzzle = 'fail';
      this.setXiangqiFailure(decision);
      this.applyProgress('fail');
      // A synchronous verdict is rendered by playXiangqiUciAt's finally block.
      if (!this.xiangqiBusy) {
        this.withGround(this.showGround);
        this.redraw();
      }
    };
    const delay = afterReply && !this.xiangqiObjective?.mate ? this.moveDuration : 0;
    if (delay) {
      this.xiangqiReplyPending = true;
      setTimeout(reveal, delay);
    } else reveal();
  };

  private readonly setXiangqiFailure = (decision: Extract<PuzzleDecision, { result: 'fail' }>): void => {
    this.xiangqiFailure = decision.reason;
    this.xiangqiFailureDetail =
      decision.needed !== undefined && decision.remaining !== undefined
        ? { needed: decision.needed, remaining: decision.remaining }
        : undefined;
    const afterReply = (treePath.size(this.path) - treePath.size(this.initialPath)) % 2 === 0;
    this.xiangqiFailedPath ??= treePath.init(afterReply ? treePath.init(this.path) : this.path);
    site.sound.say(this.failureMessage());
  };

  failureMessage = (): string =>
    this.xiangqiFailureDetail
      ? i18n.puzzle.mateAllowanceDetail(this.xiangqiFailureDetail.remaining, this.xiangqiFailureDetail.needed)
      : this.xiangqiFailure
        ? i18n.puzzle[this.xiangqiFailure]
        : i18n.puzzle.notTheMove;

  private readonly queueXiangqiReply = (
    progress: XiangqiMoveTest,
    failure?: Extract<PuzzleDecision, { result: 'fail' }>,
    exhausted = false,
  ): void => {
    const generation = this.xiangqiGeneration;
    const mode = this.mode;
    this.xiangqiReplyPending = true;
    // Prepare an uncached branch during the wait. A late proof has no
    // additional animation or one-second delay. Report errors through the
    // same retry path as a directly submitted move.
    const due = exhausted ? puzzleMateDeadlineMs : puzzleReplyMs;
    const delay = defenderDelay(0, performance.now() - this.xiangqiPlayerMoveAt, due);
    void Promise.allSettled([
      this.xiangqiStateAfter(progress.path, progress.uci),
      new Promise<void>(resolve => setTimeout(resolve, delay)),
    ]).then(([prepared]) => {
      if (generation !== this.xiangqiGeneration || mode !== this.mode || this.path !== progress.path) return;
      this.xiangqiReplyPending = false;
      void this.playXiangqiUciAt(progress.path, progress.uci, failure, prepared);
    });
  };

  addNode = (node: TreeNode, path: TreePath): void => {
    if (this.mode !== 'view') this.tree.nodeAtPath(path).children = [];
    const newPath = this.tree.addNode(node, path)!;
    this.jump(newPath);
    this.withGround(g => g.playPremove());
  };

  canUseActions = (): boolean => this.completed && !this.xiangqiBusy && !this.xiangqiReplyPending;

  canHint = (): boolean =>
    this.engineReady() &&
    !this.completed &&
    !this.xiangqiBusy &&
    !this.xiangqiReplyPending &&
    this.mode !== 'view' &&
    treePath.contains(this.path, this.initialPath) &&
    (this.node as XiangqiPuzzleNode).state.turn === (this.pov === 'white' ? 'red' : 'black');

  canRetry = (): boolean => {
    if (this.xiangqiBusy || this.xiangqiReplyPending) return false;
    if (this.viewingSolution) return this.solutionBranchesUnavailable && !this.solutionAbort;
    return (
      this.engineStatus.state === 'error' ||
      (this.engineReady() &&
        (!!this.xiangqiRetry || (this.completed && this.xiangqiFailedPath !== undefined)))
    );
  };

  retryFailedMove = (): void => {
    if (!this.canRetry()) return;
    if (this.viewingSolution) {
      void this.loadSolutionBranches();
      return;
    }
    if (this.engineStatus.state === 'error') {
      void this.prepareXiangqiEngine().then(() => {
        if (this.engineReady()) {
          this.xiangqiEngineError = false;
          this.xiangqiRetry?.();
          this.redraw();
        }
      });
      return;
    }
    if (this.xiangqiRetry) return this.xiangqiRetry();
    if (this.xiangqiFailedPath === undefined || this.xiangqiBusy) return;
    const path = this.xiangqiFailedPath;
    this.cancelXiangqiWork();
    this.xiangqiBusy = true;
    const generation = this.xiangqiGeneration;
    const finish = () => {
      if (generation !== this.xiangqiGeneration) return;
      this.jump(path);
      this.tree.nodeAtPath(path).children = [];
      this.setPath(path);
      this.xiangqiBusy = false;
      this.xiangqiFailure = undefined;
      this.xiangqiFailureDetail = undefined;
      this.xiangqiFailedPath = undefined;
      this.lastFeedback = 'init';
      this.withGround(this.showGround);
      this.redraw();
    };
    // Navigation may have moved away from the failure. Rewind from wherever
    // the board currently is, never replay a failed move just to undo it.
    if (
      this.moveDuration &&
      treePath.contains(this.path, path) &&
      treePath.size(this.path) > treePath.size(path) + 1
    ) {
      this.jump(treePath.init(this.path));
      this.redraw();
      setTimeout(finish, 250);
    } else finish();
  };

  applyProgress = (progress: undefined | 'fail' | 'win' | XiangqiMoveTest): void => {
    this.feedbackProgress.clear();
    this.previousFeedback = undefined;
    if (progress === 'fail' || progress === 'win')
      trafficActivity('puzzle.review', this.trafficAttempt, { theme: this.data.angle.key });
    if (progress === 'fail') {
      this.completed = true;
      this.lastFeedback = 'fail';
      if (this.mode === 'play') {
        if (this.streak) {
          this.failStreak(this.streak);
          this.streakFailStorage.fire();
        } else {
          this.mode = 'try';
          this.sendResult(false);
        }
      }
    } else if (progress === 'win') {
      this.completed = true;
      this.solvedMoves = Math.ceil((treePath.size(this.path) - treePath.size(this.initialPath)) / 2);
      site.sound.say(this.solvedMessage().join(' '));
      if (this.streak) this.sound.good();
      this.lastFeedback = 'win';
      if (this.mode !== 'view') {
        const first = this.mode === 'play';
        this.mode = 'view';
        if (first) void this.sendResult(true);
        else if (this.autoNext()) this.nextPuzzle();
      }
    } else if (progress) {
      this.lastFeedback = 'good';
      this.queueXiangqiReply(progress);
    }
  };

  failStreak = (streak: PuzzleStreak): void => {
    this.mode = 'view';
    streak.onComplete(false);
    setTimeout(this.viewSolution, 500);
    this.sound.end();
  };

  sendResult = async (win: boolean): Promise<void> => {
    if (this.resultSent) return Promise.resolve();
    if (this.solveStartedAt !== undefined) this.solveElapsed += performance.now() - this.solveStartedAt;
    this.solveStartedAt = undefined;
    const played = this.nodeList.slice(treePath.size(this.initialPath) + 1).map(node => node.uci!);
    trafficActivity('puzzle.review', this.trafficAttempt, { theme: this.data.angle.key });
    trackTraffic('puzzle.review', { outcome: win ? 'won' : 'failed' }, {}, this.trafficAttempt);
    this.resultSent = true;
    const continuation =
      win && !this.xiangqiObjective?.mate
        ? this.alternatives.get(played.join(' '))?.evaluation.lines[0]?.pvMoves
        : undefined;
    const post = xhr.completion(
      this.data.puzzle.id,
      this.data.angle.key,
      win,
      this.rated() && !this.hintHasBeenShown(),
      this.data.replay,
      this.streak,
      this.opts.settings.color,
      this.trafficAttempt,
      Math.ceil(played.length / 2),
      Math.round(this.solveElapsed),
      played,
      continuation,
    );
    this.pendingResult = { win, post };
    await this.saveResult();
  };

  private retrySave(message: string): Promise<boolean> {
    return confirm(message, i18n.site.retry);
  }

  private async saveResult(): Promise<void> {
    const pending = this.pendingResult;
    if (!pending || this.saving) return;
    this.saving = true;
    let res: PuzzleResult;
    try {
      for (;;) {
        try {
          res = await pending.post();
          break;
        } catch (error) {
          const message =
            error instanceof HttpError && error.status === 429
              ? i18n.site.tooManyRequests
              : i18n.site.mapSaveError;
          if (!(await this.retrySave(message))) {
            this.nextAfterSave = false;
            return;
          }
        }
      }
    } finally {
      this.saving = false;
    }
    if (this.pendingResult !== pending) return;
    this.pendingResult = undefined;
    const win = res.round?.win ?? pending.win;
    if (pending.win && !win) this.lastFeedback = 'fail';
    this.session.complete(this.data.puzzle.id, win);
    const next = res.next;
    if (next?.user && this.data.user) {
      this.data.user.rating = next.user.rating;
      this.data.user.provisional = next.user.provisional;
      this.round = res.round;
      if (res.round?.ratingDiff !== undefined)
        this.session.setRatingDiff(this.data.puzzle.id, res.round.ratingDiff);
    }
    if (next) {
      this.next.resolve(this.data.replay && res.replayComplete ? this.data.replay : next);
      if (this.streak && win) this.streak.onComplete(true, res.next);
    }
    this.redraw();
    if (!next && !this.data.replay) {
      await alert(i18n.site.puzzleThemeExhausted);
      site.redirect('/training/themes');
    } else if (this.nextAfterSave || (win && this.autoNext())) this.nextPuzzle();
  }

  private readonly isPuzzleData = (d: PuzzleData | ReplayEnd): d is PuzzleData => 'puzzle' in d;

  solvedMessage = (): [string, string] =>
    solveFeedback(this.data.puzzle.playback.objective, this.solvedMoves, this.solutions.shortestPublished);

  retryPuzzle = (): void => {
    if (!this.completed) return;
    this.trafficAttempt = trafficAttemptId();
    this.trafficStarted = false;
    trafficActivity('puzzle.solve', this.trafficAttempt, { theme: this.data.angle.key, mode: 'practice' });
    trackTraffic('puzzle.retry', {}, {}, this.trafficAttempt);
    this.cancelXiangqiWork();
    this.viewingSolution = false;
    this.tree = makeTree(buildXiangqiTree(this.data));
    this.initialPath = treePath.fromNodeList(treeOps.mainlineNodeList(this.tree.root));
    this.initialNode = this.tree.nodeAtPath(this.initialPath);
    this.solutions = new PuzzleSolutions(this.data.puzzle.playback.solutions);
    this.xiangqiHints.clear();
    this.xiangqiFailedPath = undefined;
    this.xiangqiFailureDetail = undefined;
    this.xiangqiFailure = undefined;
    this.xiangqiEngineError = false;
    this.xiangqiBestMove = true;
    this.solvedMoves = 0;
    this.lastFeedback = 'init';
    this.mode = this.resultSent ? 'try' : 'play';
    this.showHint(false);
    this.jump(this.initialPath);
    this.withGround(g => {
      g.cancelPremove();
      g.select();
      g.setMarks([]);
    });
    this.redraw();
  };

  nextPuzzle = (): void => {
    trackTraffic('puzzle.next', {}, {}, this.trafficAttempt);
    if (!this.completed) return;
    if (this.streak && this.lastFeedback !== 'win') {
      if (this.lastFeedback === 'fail') site.redirect(this.routerWithLang('/streak'));
      return;
    }
    this.cancelXiangqiWork();
    if (this.mode !== 'view') {
      this.sendResult(false);
      this.mode = 'view';
    }

    if (this.pendingResult) {
      this.nextAfterSave = true;
      void this.saveResult();
      return;
    }

    const current = this.next;
    current.promise.then(n => {
      if (this.next === current && this.isPuzzleData(n)) {
        this.initiate(n);
        this.redraw();
      }
    });

    if (this.data.replay && this.round === undefined) {
      site.redirect(`/training/dashboard/${this.data.replay.days}`);
    }

    if (!this.streak && !this.data.replay) {
      const path = this.routerWithLang(`/training/${this.data.angle.key}`);
      if (location.pathname !== path) history.replaceState(null, '', path);
    }
  };

  // Keep a verdict on the solver's move through the reply. History, hints,
  // solution review and ungraded analysis moves have no attempt of their own.
  get moveFeedback(): MoveFeedback | undefined {
    if (this.viewingSolution || this.xiangqiEngineError) return;
    if (this.preview)
      return this.preview.evaluating ? { glyph: 'evaluating', move: this.preview.evaluating } : undefined;
    const current = this.node as XiangqiPuzzleNode;
    const solver = current.attempt
      ? current
      : (this.nodeList[this.nodeList.length - 2] as XiangqiPuzzleNode | undefined);
    if (!solver?.attempt || !solver.uci || (solver !== current && solver.puzzle === 'win')) return;
    const { published, used, searched, allowanceActive } = solver.attempt;
    const pending = !solver.puzzle;
    if (pending && (!searched || !(this.xiangqiBusy || this.xiangqiReplyPending))) return;
    const glyph = pending
      ? 'evaluating'
      : solver.puzzle === 'fail'
        ? 'failed'
        : published
          ? 'published'
          : 'accepted';
    return {
      glyph,
      move: solver.uci,
      allowance: allowanceActive
        ? {
            total: this.xiangqiAllowance,
            left: Math.max(0, this.xiangqiAllowance - used + (pending ? 1 : 0)),
          }
        : undefined,
    };
  }

  get panelMove(): MoveFeedback | undefined {
    if (this.preview) return this.previousFeedback;
    return this.feedbackProgress.visible ? this.moveFeedback : (this.previousFeedback ?? this.moveFeedback);
  }

  get waitingForMove(): boolean {
    return this.lastFeedback === 'init' && !this.previousFeedback;
  }

  setAutoShapes = (): void =>
    this.withGround(g => {
      const move = this.showHint() ? nextXiangqiMove(this) : undefined;
      const squares = move && splitXiangqiUci(move);
      const marks: BoardMark[] = [...(this.googlyEyes?.() ?? [])];
      if (squares) marks.push({ from: squares[0], brush: 'green' });
      const feedback = this.moveAnnotations() && !this.blindfold() && this.moveFeedback;
      if (feedback) {
        const dest = splitXiangqiUci(feedback.move)?.[1];
        const reply =
          !this.preview && this.node.uci && this.node.uci !== feedback.move && splitXiangqiUci(this.node.uci);
        if (dest && (!reply || reply[1] !== dest))
          marks.push({
            from: dest,
            followPiece: true,
            svg: `<g class="puzzle-glyph ${feedback.glyph}">${puzzleGlyphs[feedback.glyph](0)}</g>`,
          });
      }
      g.setMarks(marks, 'annotation');
    });

  jump = (path: TreePath, correction?: 'correction'): void => {
    const pathChanged = path !== this.path;
    const previousPath = this.path;
    this.setPath(path);
    const forward = pathChanged && treePath.init(path) === previousPath;
    const backward = pathChanged && treePath.init(previousPath) === path;
    const confirmationId = forward ? this.preview?.id : undefined;
    if (pathChanged) this.preview = undefined;
    this.withGround(g =>
      this.showGround(g, {
        kind:
          correction ??
          (confirmationId ? 'confirmation' : forward ? 'forward' : backward ? 'backward' : 'jump'),
        ...(confirmationId ? { id: confirmationId } : {}),
        ...(backward ? { effects: [] } : {}),
      }),
    );
    if (forward) this.playXiangqiSound(previousPath, path, confirmationId);
    this.autoScrollRequested = true;
    pubsub.emit('ply', this.node.ply);
  };

  userJump = (path: TreePath): void => {
    if (this.xiangqiBusy || this.xiangqiReplyPending) return;
    this.withGround(g => g.select());
    this.jump(path);
  };

  userJumpPlyDelta = (plyDelta: Ply) => {
    // ensure we are jumping to a valid ply
    let maxValidPly = this.mainline.length - 1;
    if (last(this.mainline)?.puzzle === 'fail' && this.mode !== 'view') maxValidPly -= 1;
    const newPly = Math.min(Math.max(this.node.ply + plyDelta, 0), maxValidPly);
    this.userJump(treePath.fromNodeList(this.mainline.slice(0, newPly + 1)));
  };

  toggleHint = (): void => void this.prepareHint();

  private readonly prepareHint = async (): Promise<void> => {
    if (!this.canHint()) return;
    this.xiangqiRetry = undefined;
    if (!this.showHint() && !nextXiangqiMove(this)) {
      const generation = this.xiangqiGeneration;
      const path = this.path;
      this.xiangqiBusy = true;
      this.xiangqiEvaluating = true;
      this.xiangqiEngineError = false;
      this.redraw();
      try {
        const evaluation = await this.getXiangqiEngine().evaluate(this.node.fen, {
          initialFen: this.tree.root.fen,
          moves: this.nodeList.slice(1).map(node => node.uci!),
          ruleset: this.data.game.ruleset,
        });
        if (generation !== this.xiangqiGeneration || path !== this.path) return;
        if (
          !evaluation.bestMove ||
          !(this.node as XiangqiPuzzleNode).state.legalMoves.includes(evaluation.bestMove)
        )
          throw new Error('Pikafish returned no legal hint');
        const played = this.nodeList.slice(treePath.size(this.initialPath) + 1).map(node => node.uci!);
        this.xiangqiHints.set(played.join(' '), evaluation.bestMove);
      } catch (error) {
        if (generation === this.xiangqiGeneration) {
          console.error(error);
          this.xiangqiEngineError = true;
          this.xiangqiRetry = this.toggleHint;
        }
        return;
      } finally {
        if (generation === this.xiangqiGeneration) {
          this.xiangqiBusy = false;
          this.xiangqiEvaluating = false;
          this.withGround(this.showGround);
          this.redraw();
        }
      }
    }
    this.showHint.toggle();
    if (this.showHint()) this.hintHasBeenShown(true);
    this.setAutoShapes();
    const hint = this.showHint() && nextXiangqiMove(this);
    const squares = hint && splitXiangqiUci(hint);
    this.withGround(g => g.select(squares ? squares[0] : undefined));
    this.redraw();
  };

  canViewSolution = (): boolean => this.canUseActions() && !this.solutionAbort;

  viewSolution = async (): Promise<void> => {
    if (!this.canViewSolution()) return;
    trackTraffic('puzzle.revealed', {}, {}, this.trafficAttempt);
    trafficActivity('puzzle.review', this.trafficAttempt, { theme: this.data.angle.key });
    this.cancelXiangqiWork();
    this.xiangqiEngineError = false;
    this.xiangqiFailure = undefined;
    this.xiangqiFailureDetail = undefined;
    this.xiangqiFailedPath = undefined;
    if (!this.viewingSolution) {
      if (!this.resultSent) void this.sendResult(false);
      this.tree = buildSolutionTree(this.data);
      this.initialPath = treePath.root;
      this.initialNode = this.tree.root;
      this.mode = 'view';
      this.viewingSolution = true;
    }
    this.jump(treePath.root);
    this.redraw();
    await this.loadSolutionBranches();
  };

  private readonly loadSolutionBranches = async (): Promise<void> => {
    const generation = this.xiangqiGeneration;
    this.solutionBranchesUnavailable = false;
    for (const line of this.data.puzzle.playback.solutions.slice(1)) {
      if (this.tree.pathExists(treePath.join(line))) continue;
      const abort = (this.solutionAbort = new AbortController());
      const timer = setTimeout(() => abort.abort(), 15_000);
      this.redraw();
      try {
        const branch = await replaySolutionBranch(this.data, line, abort.signal);
        if (generation !== this.xiangqiGeneration) return;
        this.tree.merge(branch);
        this.mainline = treeOps.mainlineNodeList(this.tree.root);
      } catch (error) {
        if (generation !== this.xiangqiGeneration) return;
        console.warn('Puzzle solution branch unavailable', this.data.puzzle.id, line, error);
        this.solutionBranchesUnavailable = true;
      } finally {
        clearTimeout(timer);
        if (this.solutionAbort === abort) this.solutionAbort = undefined;
      }
      this.redraw();
    }
  };

  skip = () => {
    if (!this.streak || !this.streak.data.skip || this.mode !== 'play') return;
    this.streak.skip();
    this.userJump(treePath.fromNodeList(this.mainline));
    const moveIndex = treePath.size(this.path) - treePath.size(this.initialPath);
    const solution = this.data.puzzle.playback.solutions[0][moveIndex];
    this.playUci(solution);
    this.playBestMove();
  };

  flip = () => {
    this.flipped.toggle();
    this.cgVersion++;
    this.withGround(g =>
      g.setPresentation({
        ...g.getPresentation(),
        perspective: g.getPresentation().perspective === 'red' ? 'black' : 'red',
      }),
    );
    this.redraw();
  };

  vote = (v: boolean) => {
    xhr.vote(this.data.puzzle.id, v);
    this.voted = this.voted === v ? undefined : v;
    this.redraw();
  };

  voteTheme = (theme: ThemeKey, v: boolean) => {
    if (this.round) {
      this.round.themes = this.round.themes || {};
      if (v === this.round.themes[theme]) {
        delete this.round.themes[theme];
        xhr.voteTheme(this.data.puzzle.id, theme, undefined);
      } else {
        if (v || this.data.puzzle.themes.includes(theme)) this.round.themes[theme] = v;
        else delete this.round.themes[theme];
        xhr.voteTheme(this.data.puzzle.id, theme, v);
      }
      this.redraw();
    }
  };
  blindfold = (v?: boolean): boolean => {
    if (v !== undefined && v !== this.blindfolded()) {
      this.blindfolded(v);
      this.setAutoShapes();
      this.redraw();
    }
    return this.blindfolded();
  };
  playBestMove = (): void => {
    const uci = nextXiangqiMove(this);
    if (uci) this.playUci(uci);
  };
  autoNexting = () => this.lastFeedback === 'win' && this.autoNext();
  getOrientation = () =>
    this.withGround(g => (g.getPresentation().perspective === 'red' ? 'white' : 'black'))!;
  allThemes?: { dynamic: string[]; static: Set<string> };
  toggleRated = () => this.rated(!this.rated());
  getNode = () => this.node;
  routerWithLang = (path: string): string => {
    if (document.body.hasAttribute('data-user')) return path;
    const language = document.documentElement.lang.slice(0, 2);
    return language === 'en' ? path : `/${language}${path}`;
  };
}
