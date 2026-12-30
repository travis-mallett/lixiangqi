import { type BoardView, type BoardTransition, coordinateMove, positionToFen } from '@lixiangqi/board';
import { type ArrowKey, type KeyboardMove, ctrl as makeKeyboardMove } from 'keyboard-move';

import {
  defined,
  prop,
  toggle,
  debounce,
  throttle,
  requestIdleCallbackSafe,
  propWithEffect,
  type Prop,
  type Toggle,
} from 'lib';
import { xiangqiPosition } from 'lib/board';
import { dispatchChessgroundResize } from 'lib/boardResize';
import {
  AnalysisCloud,
  CevalCtrl,
  isFirstEvalBetter,
  loadEngineSettings,
  type CevalHandler,
  type CevalOpts,
} from 'lib/ceval';
import type { ExplorerResult } from 'lib/ceval/view/suggestions';
import { ChatCtrl } from 'lib/chat/chatCtrl';
import { displayColumns } from 'lib/device';
import {
  analysisStartFen,
  isXiangqiCapture,
  playable,
  playedTurns,
  validUci,
  type AnalysisVariant,
} from 'lib/game';
import { banqiRevealChoices } from 'lib/game/banqi';
import { revealChoices } from 'lib/game/jieqi';
import { chooseReveal } from 'lib/game/view/reveal';
import { type XiangqiSide as Color, oppositeSide as opposite } from 'lib/game/xiangqi';
import { requestXiangqi } from 'lib/game/xiangqiApi';
import type { RulesState } from 'lib/game/xiangqiNotation';
import { xiangqiMoveEffects } from 'lib/game/xiangqiSound';
import { pubsub } from 'lib/pubsub';
import { storedBooleanProp } from 'lib/storage';
import { createAnalysisUrl, makeTree, readAnalysisUrl, treeOps, treePath, type TreeWrapper } from 'lib/tree';
import { createMoveTree } from 'lib/tree/native';
import { completeNode } from 'lib/tree/node';
import type { ClientEval, LocalEval, ServerEval, TreeNode, TreePath } from 'lib/tree/types';
import { alert, confirm } from 'lib/view';
import { variantLabel } from 'lib/view/variantChoices';
import { textRaw as xhrTextRaw } from 'lib/xhr';

import { CommentForm } from './annotations/commentForm';
import { GlyphForm } from './annotations/glyphForm';
import { Autoplay, type AutoplayDelay } from './autoplay';
import { compute as computeAutoShapes } from './autoShape';
import * as ground from './board';
import EvalCache from './evalCache';
import LocalAnalysis from './evalChart/localAnalysis';
import ExplorerCtrl from './explorer/explorerCtrl';
import { ForkCtrl } from './fork';
import { GameNotebook } from './gameNotebook';
import { IdbTree } from './idbTree';
import type { AnalyseOpts, AnalyseData, Player, ServerEvalData, NvuiPlugin } from './interfaces';
import * as keyboard from './keyboard';
import LiveAnnotate, { cloudBookEval } from './liveAnnotate';
import MotifCtrl from './motif/motifCtrl';
import Navigate from './navigate';
import { nextGlyphSymbol } from './nodeFinder';
import notationImport from './notationImport';
import { LocalAnalysisPersistence, StudyPersistence, type AnalysisPersistence } from './persistence';
import { draftUrl, positionUrl } from './persistence/draftLocation';
import { restoreReplayDraft } from './persistence/replayDraft';
import { fetchCatalogAnalyseData } from './pgn/catalogGame';
import { PgnImportInput } from './pgn/pgnImport';
import { AnalysisShare } from './pgn/share';
import { TagsForm } from './pgn/tagsForm';
import { make as makePractice, type PracticeCtrl } from './practice/practiceCtrl';
import { start as startRetro, type RetroCtrl } from './retrospect/retroCtrl';
import { SettingsCtrl } from './settingsCtrl';
import { make as makeSocket, type Socket } from './socket';
import { studyMarks, storedStudyLocation } from './study/boardMarks';
import type GamebookPlayCtrl from './study/gamebook/gamebookPlayCtrl';
import type { AnaMove } from './study/interfaces';
import { studyPositionLink } from './study/positionLink';
import type StudyCtrl from './study/studyCtrl';
import { TreeView } from './treeView/treeView';
import type { InlineTitleTarget, WorkspaceModal } from './workspace/workspaceView';

export default class AnalyseCtrl implements CevalHandler {
  data: AnalyseData;
  element: HTMLElement;
  tree: TreeWrapper;
  socket: Socket;
  board: BoardView;
  private boardTransition: BoardTransition = { kind: 'initial' };
  ceval: CevalCtrl;
  evalCache: EvalCache;
  private readonly book = new AnalysisCloud();
  private bookRequest?: AbortController;
  bookResult?: ExplorerResult;
  get awaitingBook(): boolean {
    return !!this.bookRequest;
  }
  cancelBook(): void {
    this.bookRequest?.abort();
    this.bookRequest = undefined;
    this.bookResult = undefined;
  }
  liveAnnotate = new LiveAnnotate();
  navigate: Navigate;
  idbTree: IdbTree = new IdbTree(this);
  actionMenu: Toggle = toggle(false);
  isEmbed: boolean;

  // current tree state, cursor, and denormalized node lists
  path: TreePath;
  node: TreeNode;
  nodeList: TreeNode[];
  mainline: TreeNode[];

  // sub controllers
  autoplay: Autoplay;
  explorer: ExplorerCtrl;
  notebook?: GameNotebook;
  retro?: RetroCtrl;
  fork: ForkCtrl;
  practice?: PracticeCtrl;
  study?: StudyCtrl;
  chatCtrl?: ChatCtrl;
  motif: MotifCtrl;
  persistence: AnalysisPersistence;
  localAnalysis: LocalAnalysis;
  commentForm: CommentForm;
  glyphForm: GlyphForm;
  tags: TagsForm;
  share: AnalysisShare;
  pgnImportInput = new PgnImportInput();
  activeWorkspaceModal: Prop<WorkspaceModal | null> = prop(null);
  inlineTitleTarget?: InlineTitleTarget;
  private readonly localSideDrawerOpen = prop(false);
  private readonly localLeftPanelCollapsed = prop(false);
  private readonly localUnderboardCollapsed = prop(false);

  // state flags
  justPlayed?: string; // pos
  redirecting = false;
  onMainline = true;
  synthetic: boolean; // false if coming from a real game
  ongoing: boolean; // true if real game is ongoing
  private readonly cevalEnabledProp: Prop<boolean>;

  // display flags
  flipped = false;
  showComments = true; // whether to display comments in the move tree
  settings: SettingsCtrl;
  private readonly showCevalProp: Prop<boolean>;
  keyboardHelp: boolean = location.hash === '#keyboard';
  threatMode: Prop<boolean> = prop(false);

  treeView: TreeView;
  cgVersion = {
    js: 1, // increment to recreate chessground
    dom: 1,
  };

  // underboard & workspace inputs
  fenInput?: string;
  fenError?: string;
  pgnInput?: string;
  pgnError?: string;
  draftName?: string;
  catalogSource?: { ref: string };
  private handoff = false;
  positionPending = false;
  serverAnalysisInProgress = false;
  serverAnalysisSubmitting = false;

  // other paths
  initialPath: TreePath;
  contextMenuPath?: TreePath;
  gamePath?: TreePath;
  pendingCopyPath: Prop<TreePath | null>;
  pendingDeletionPath: Prop<TreePath | null>;

  // misc
  requestInitialPly?: number; // start ply from the URL location hash
  nvui?: NvuiPlugin;
  pvUciQueue: Uci[] = [];
  keyboardMove?: KeyboardMove;

  constructor(
    readonly opts: AnalyseOpts,
    readonly redraw: Redraw,
    makeStudy?: typeof StudyCtrl,
  ) {
    this.data = opts.data;
    this.element = opts.element;
    this.isEmbed = !!opts.embed;
    this.cevalEnabledProp = opts.scratchpadLifetime
      ? prop(false)
      : storedBooleanProp('engine.enabled', false);
    this.showCevalProp = opts.scratchpadLifetime
      ? prop(false)
      : storedBooleanProp('analyse.show-engine', this.cevalEnabledProp());
    this.serverAnalysisInProgress = Boolean(opts.analysisInProgress);
    this.settings = new SettingsCtrl(() => {
      this.setAutoShapes();
      this.redraw();
    }, !!opts.inGame);
    this.treeView = new TreeView(this);
    this.navigate = new Navigate(this);
    this.motif = new MotifCtrl(this.settings, () => {
      this.setAutoShapes();
      this.redraw();
    });

    if (site.blindMode)
      site.asset.loadEsm<NvuiPlugin>('analyse.nvui', { init: this }).then(nvui => {
        this.nvui = nvui;
        this.redraw();
      });

    this.instanciateEvalCache();
    this.persistence = new LocalAnalysisPersistence(this);
    this.commentForm = new CommentForm(this);
    this.glyphForm = new GlyphForm(this);
    this.tags = new TagsForm(this, opts.tagTypes ? opts.tagTypes.split(',') : undefined);
    this.share = new AnalysisShare(this);
    this.localAnalysis = new LocalAnalysis(this, () => this.persistence.scopeId());

    const searchParams = new URLSearchParams(location.search);
    if (!opts.study && !opts.embed) this.draftName = searchParams.get('draft') || undefined;
    let handoffPath: TreePath | undefined;

    if (!opts.study && !opts.embed && this.data.game.id === 'synthetic') {
      try {
        const handoff = readAnalysisUrl(location.hash);
        if (handoff) {
          this.handoff = true;
          this.draftName = 'handoff-' + handoff.id;
          const rawKey = (handoff.tree.root.state.variant ?? 'xiangqi') as AnalysisVariant;
          const name = variantLabel(rawKey);
          const key = rawKey as VariantKey;
          this.data = {
            ...this.data,
            orientation: handoff.orientation,
            game: {
              ...this.data.game,
              fen: handoff.initialFen,
              initialFen: handoff.initialFen,
              player: handoff.tree.root.state.turn,
              turns: handoff.tree.root.ply,
              variant: { key, name, short: name },
            },
            tree: handoff.tree.root,
          };
          handoffPath = handoff.activePath;
        }
      } catch (err) {
        this.pgnError = err instanceof Error ? err.message : String(err);
      }
    }

    this.initialize(this.data, false);
    if (opts.inGame) this.notebook = new GameNotebook(this);
    this.initCeval();
    this.pendingCopyPath = propWithEffect(null, this.redraw);
    this.pendingDeletionPath = propWithEffect(null, this.redraw);
    this.initialPath = handoffPath ?? this.makeInitialPath();
    this.setPath(this.initialPath);

    this.showGround();
    this.resetAutoShapes();
    this.explorer.setNode();
    this.study = opts.study && makeStudy ? new makeStudy(opts.study, this, opts.relay) : undefined;
    if (this.study) this.persistence = new StudyPersistence(this, this.study);

    if (location.hash === '#practice' || this.study?.data.chapter.practice) this.togglePractice();
    else if (location.hash === '#menu') requestIdleCallbackSafe(this.actionMenu.toggle, 500);
    if (!this.practice) this.startCeval();
    if (opts.scratchpadLifetime) {
      keyboard.bind(this, opts.scratchpadLifetime);
      return;
    }
    if (this.study || this.isEmbed) keyboard.bind(this);

    const urlEngine = searchParams.get('engine');
    if (urlEngine && !opts.inGame) {
      try {
        this.ceval.selectEngine(urlEngine);
        this.cevalEnabled(true);
        this.threatMode(false);
      } catch (e) {
        console.info(e);
      }
      site.redirect('/analysis');
    }
    if (this.opts.chat && !this.isEmbed) {
      this.chatCtrl = new ChatCtrl(
        { ...this.opts.chat, enhance: { plies: true, boards: !!this.study?.relay } },
        this.redraw,
      );
    }
    pubsub.on('jump', (ply: string) => {
      this.jumpToMain(parseInt(ply));
      this.redraw();
    });

    pubsub.on('ply.trigger', () =>
      pubsub.emit('ply', this.node.ply, this.tree.lastMainlineNode(this.path).ply === this.node.ply),
    );
    pubsub.on('analysis.chart.click', index => {
      this.jumpToIndex(index);
      this.redraw();
    });
    pubsub.on('board.change', () => {
      if (this.board) {
        this.board.redraw();
        redraw();
      }
    });
    (window as any).lichess.analysis = {
      playUci: this.playUci,
      navigate: this.navigate,
    };
    (window as any).lixiangqiBoard = () => this.board;
  }

  async startWorkspace(): Promise<void> {
    if (this.opts.inGame) return this.notebook!.load();
    const params = new URLSearchParams(location.search);
    const catalog = this.synthetic && !this.study && !this.isEmbed && params.get('game')?.trim();
    if (this.opts.inlinePgn) await this.changePgn(this.opts.inlinePgn, true);
    else if (!this.handoff && catalog)
      await this.loadCatalogGame(catalog, params.get('database') || undefined);
    else await this.mergeIdbThenShowTreeView(this.handoff);
    if (!this.study && !this.isEmbed) keyboard.bind(this);
  }

  initialize(data: AnalyseData, merge: boolean): void {
    this.data = data;
    this.synthetic = data.game.id === 'synthetic';
    this.ongoing = !this.synthetic && playable(data);
    this.treeView.hidden = true;
    const prevTree = merge && this.tree.root;
    this.tree = makeTree(completeNode(this.data.tree));
    if (data.notebook)
      this.tree = makeTree(restoreReplayDraft(this.tree.root, completeNode(data.notebook.root)));
    if (prevTree && prevTree.fen === this.tree.root.fen && prevTree.ruleset === this.tree.root.ruleset)
      treeOps.mergeBranches(this.tree.root, prevTree, child => !!this.study?.privateMoves.has(child));
    treeOps.updateAll(this.tree.root, this.ensureServerEvalNodes);
    const mainline = treeOps.mainlineNodeList(this.tree.root);

    this.autoplay = new Autoplay(this);
    this.socket ??= makeSocket(this.opts.socketSend, this);
    if (this.explorer) this.explorer.destroy();
    this.explorer = new ExplorerCtrl(this, this.opts.explorer, this.explorer);
    this.gamePath = this.synthetic || this.ongoing ? undefined : treePath.fromNodeList(mainline);
    this.fork = new ForkCtrl(this);
  }

  get variantKey(): VariantKey {
    return this.data.game.variant.key;
  }

  private readonly makeInitialPath = (): TreePath => {
    // if correspondence, always use latest actual move to set 'current' style
    if (this.ongoing) return treePath.fromNodeList(treeOps.mainlineNodeList(this.tree.root));
    const loc = window.location;
    if (this.opts.study && loc.hash.startsWith('#position=')) {
      const node = studyPositionLink(this.tree, loc.hash) ?? this.tree.root;
      this.requestInitialPly = node.ply;
      return node.path;
    }
    const hashPly = loc.hash === '#last' ? this.tree.lastPly() : parseInt(loc.hash.slice(1)),
      startPly = hashPly >= 0 ? hashPly : this.opts.inlinePgn ? this.tree.lastPly() : undefined;
    if (defined(startPly)) {
      // remove location hash - https://stackoverflow.com/questions/1397329/how-to-remove-the-hash-from-window-location-with-javascript-without-page-refresh/5298684#5298684
      window.history.replaceState(null, '', loc.pathname + loc.search);
      this.requestInitialPly = startPly;
      const mainline = treeOps.mainlineNodeList(this.tree.root);
      return treeOps.takePathWhile(mainline, n => n.ply <= startPly);
    } else return treePath.root;
  };

  private readonly setPath = (path: TreePath): void => {
    this.path = path;
    this.nodeList = this.tree.getNodeList(path);
    this.node = treeOps.last(this.nodeList) as TreeNode;
    this.mainline = treeOps.mainlineNodeList(this.tree.root);
    this.onMainline = this.tree.pathIsMainline(path);
    this.fenInput = undefined;
    this.pgnInput = undefined;
    this.idbTree.revealNode();
  };

  flip = () => {
    if (this.study?.onFlip(!this.flipped) === false) return;
    this.flipped = !this.flipped;
    this.board?.setPresentation(ground.presentation(this));
    if (this.retro) startRetro(this);
    this.setAutoShapes();
    if (this.practice) this.startCeval();
    this.explorer.onFlip();
    this.onChange();
    this.redraw();
  };

  topColor(): Color {
    return opposite(this.bottomColor());
  }

  bottomColor(): Color {
    return this.flipped ? opposite(this.data.orientation) : this.data.orientation;
  }

  bottomIsRed = () => this.bottomColor() === 'red';

  getOrientation(): Color {
    return this.bottomColor();
  }

  getNode(): TreeNode {
    return this.node;
  }

  turnColor(): Color {
    return this.node.state.turn;
  }

  togglePlay(delay: AutoplayDelay): void {
    this.autoplay.toggle(delay);
    this.actionMenu(false);
  }

  private showGround(): void {
    this.withBoard(board => {
      board.setPresentation(ground.presentation(this));
      board.display(xiangqiPosition(this.node.fen, this.node.uci, this.node.check()), this.boardTransition);
      this.boardTransition = { kind: 'jump' };
      board.setInteraction(ground.interaction(this));
      board.setMarks(studyMarks(this.node.shapes));
      this.setAutoShapes();
      board.playPremove();
    });
    this.pluginUpdate(this.node.fen);
    this.onChange();
  }

  serverMainline = () => this.mainline.slice(0, playedTurns(this.data) + 1);

  setBoard = (board: BoardView) => {
    this.board = board;
    this.cgVersion.dom = this.cgVersion.js;
    if (this.data.pref.keyboardMove && !this.study?.relay) {
      this.keyboardMove ??= makeKeyboardMove({
        ...this,
        data: { game: this.data.game, player: { color: 'both' as const } },
        flipNow: this.flip,
        resolveNotation: async notation => {
          const path = this.path,
            tree = this.tree;
          const result = await requestXiangqi<{ move: string }>('/api/analysis/notation-move', {
            ...tree.positionAt(path),
            notation,
          });
          return this.path === path && this.tree === tree ? result.move : undefined;
        },
      });
      this.keyboardMove.update({ fen: this.node.fen, canMove: true, board });
      requestAnimationFrame(() => this.redraw());
    }
    this.showGround();
  };

  private readonly onChange: () => void = throttle(300, () => {
    pubsub.emit('analysis.change', this.node.fen, this.path);
  });

  private readonly updateHref: () => void = debounce(() => {
    if (this.ongoing || (this.synthetic && !this.draftName && !this.opts.inlinePgn)) return;
    if (!this.opts.inGame && !this.opts.study && !location.hash.startsWith('#analysis=')) {
      const hash = this.synthetic && this.node.ply === this.tree.root.ply ? '' : '#' + this.node.ply;
      window.history.replaceState(null, '', location.pathname + location.search + hash);
    }
  }, 750);

  playedLastMoveMyself = () =>
    !!this.justPlayed && !!this.node.uci && this.node.uci.startsWith(this.justPlayed);

  jump(path: TreePath): void {
    const pathChanged = path !== this.path;
    const previousNode = this.node;
    if (this.path !== path)
      this.treeView.requestAutoScroll(treeOps.distance(this.path, path) > 8 ? 'instant' : 'smooth');
    this.setPath(path);
    if (pathChanged) {
      if (this.study) this.study.setPath(path, this.node);
      else this.commentForm.onSetPath(this.persistence.scopeId(), path, this.node);
      if (this.retro) this.retro.onJump();
      const distance = this.node.ply - previousNode.ply;
      this.boardTransition =
        Math.abs(distance) === 1
          ? {
              kind: distance > 0 ? 'forward' : 'backward',
              id: this.path,
              effects: xiangqiMoveEffects(
                {
                  ...this.node.state,
                  capture: this.node.state.capture ?? isXiangqiCapture(previousNode.fen, this.node.fen),
                },
                this.board?.element.dataset.board,
              ),
            }
          : { kind: 'jump' };
      this.threatMode(false);
      this.ceval?.reset();
      this.startCeval();
      site.sound.saySan(this.node.notation, true);
    }
    this.justPlayed = undefined;
    this.explorer.setNode();
    this.updateHref();
    if (pathChanged) {
      if (this.practice) this.practice.onJump();
      if (this.study) this.study.onJump();
    }
    pubsub.emit('ply', this.node.ply, this.tree.lastMainlineNode(this.path).ply === this.node.ply);
    this.showGround();
  }

  userJump = (path: TreePath): void => {
    this.autoplay.stop();
    if (!this.gamebookPlay()) this.withBoard(cg => cg.select());
    if (this.practice) {
      const prev = this.path;
      this.practice.preUserJump(prev, path);
      this.jump(path);
      this.withBoard(cg => cg.cancelPremove());
      this.practice.postUserJump(prev, this.path);
    } else this.jump(path);
  };

  canJumpTo = (path: TreePath): boolean => !this.study || this.study.canJumpTo(path);

  userJumpIfCan(path: TreePath, sideStep = false): void {
    if (path === this.path || !this.canJumpTo(path)) return;
    if (sideStep) {
      // when stepping lines, anchor the chessground animation at the parent
      this.node = this.tree.nodeAtPath(treePath.init(path));
      this.board?.display(xiangqiPosition(this.node.fen), { kind: 'jump' });
    }
    this.userJump(path);
  }

  mainlinePlyToPath(ply: Ply): TreePath {
    return treeOps.takePathWhile(this.mainline, n => n.ply <= ply);
  }

  jumpToMain = (ply: Ply): void => {
    this.userJump(this.mainlinePlyToPath(ply));
  };

  jumpToIndex = (index: number): void => {
    this.jumpToMain(index + 1 + this.tree.root.ply);
  };

  jumpToGlyphSymbol(color: Color, symbol: string): void {
    const node = nextGlyphSymbol(color, symbol, this.mainline, this.node.ply);
    if (node) this.jumpToMain(node.ply);
    this.redraw();
  }

  async reloadData(
    data: AnalyseData,
    merge: boolean,
    acceptDraft = false,
    initialPly?: number,
  ): Promise<void> {
    this.commentForm.flush();
    this.localAnalysis?.reset();
    this.initialize(data, merge);
    this.redirecting = false;
    this.setPath(treePath.root);
    if (initialPly !== undefined) this.setPath(this.mainlinePlyToPath(initialPly));
    this.initCeval();
    this.instanciateEvalCache();
    this.startCeval();
    this.cgVersion.js++;
    await this.mergeIdbThenShowTreeView(acceptDraft);
  }

  private pgnRequest = 0;

  async changePgn(pgn: string, andReload: boolean, current = () => true): Promise<AnalyseData | undefined> {
    const request = ++this.pgnRequest;
    this.pgnError = '';
    try {
      const data: AnalyseData = {
        ...(await notationImport(pgn)),
        orientation: this.bottomColor(),
        pref: this.data.pref,
        externalEngines: this.data.externalEngines,
      } as AnalyseData;
      if (request !== this.pgnRequest || !current()) return;
      if (andReload) {
        const tree = makeTree(completeNode(data.tree));
        if (this.opts.inlinePgn || this.study || this.isEmbed || this.synthetic) {
          this.catalogSource = undefined;
          await this.reloadData(data, false, false, tree.lastPly());
        } else {
          const path = treePath.fromNodeList(treeOps.mainlineNodeList(tree.root));
          const url = await this.idbTree.importUrl(tree, path, this.bottomColor());
          if (request === this.pgnRequest && current())
            location.assign(url ?? createAnalysisUrl(tree, this.bottomColor(), path));
        }
      }
      return data;
    } catch (err) {
      if (request !== this.pgnRequest || !current()) return;
      this.pgnError = (err as Error).message;
      requestAnimationFrame(this.redraw);
    }
    return undefined;
  }

  changeFen(fen: FEN): void {
    void this.loadPosition(fen);
  }

  async loadPosition(fen: FEN, explicitPathUrl?: string): Promise<boolean> {
    const trimmed = fen.trim();
    if (!trimmed || this.positionPending) return false;
    this.fenError = undefined;
    this.positionPending = true;
    this.redraw();
    try {
      const state = await requestXiangqi<RulesState>('/api/analysis/position', {
        initialFen: trimmed,
        moves: [],
      });
      const root = createMoveTree(state).root;
      const rawKey = (state.variant ?? 'xiangqi') as AnalysisVariant;
      const name = variantLabel(rawKey);
      const key = rawKey as VariantKey;
      const nextData: AnalyseData = {
        ...this.data,
        game: {
          ...this.data.game,
          id: 'synthetic',
          fen: state.fen,
          initialFen: state.fen,
          player: state.turn,
          turns: state.ply,
          status: { id: 20, name: 'started' },
          variant: { key, name, short: name },
        },
        player: { color: 'red' } as Player,
        opponent: { color: 'black' } as Player,
        tree: root,
        userAnalysis: true,
        analysis: undefined,
      };
      this.fenInput = undefined;
      this.pgnInput = undefined;
      this.pgnError = undefined;
      const targetUrl = explicitPathUrl ?? positionUrl(key, state.fen);
      if (!this.synthetic) {
        location.assign(targetUrl);
        return true;
      }
      this.pgnRequest++;
      this.requestInitialPly = undefined;
      this.draftName = undefined;
      this.catalogSource = undefined;
      window.history.replaceState(null, '', targetUrl);
      await this.reloadData(nextData, false);
      return true;
    } catch (err) {
      this.fenError = err instanceof Error ? err.message : String(err);
      return false;
    } finally {
      this.positionPending = false;
      this.redraw();
    }
  }

  switchVariant = (variant: AnalysisVariant): void => {
    if (variant === 'threeKingdoms') {
      window.location.href = '/analysis/threeKingdoms';
      return;
    }
    void this.loadPosition(
      analysisStartFen(variant),
      variant === 'xiangqi' ? '/analysis' : `/analysis/${variant}`,
    );
  };

  private async loadCatalogGame(gameId: string, database?: string): Promise<void> {
    const request = ++this.pgnRequest;
    this.positionPending = true;
    this.pgnError = undefined;
    this.redraw();
    try {
      const { catalogId, ...partial } = await fetchCatalogAnalyseData({
        gameId,
        database,
        explorerEndpoint: this.opts.explorer.endpoint,
      });
      const nextData: AnalyseData = {
        ...partial,
        orientation: this.bottomColor(),
        pref: this.data.pref,
        externalEngines: this.data.externalEngines,
      } as AnalyseData;
      if (request !== this.pgnRequest) return;
      // A database-specific alias and the catalog listing must select the same bookmark.
      this.catalogSource = { ref: catalogId };
      this.draftName = 'catalog-' + JSON.stringify([database ?? '', gameId]);
      const targetPly =
        this.requestInitialPly ?? treeOps.last(treeOps.mainlineNodeList(completeNode(nextData.tree)))!.ply;
      await this.reloadData(nextData, false, true, targetPly);
    } catch (err) {
      if (request === this.pgnRequest) this.pgnError = err instanceof Error ? err.message : String(err);
    } finally {
      this.treeView.hidden = false;
      this.positionPending = false;
      this.redraw();
    }
  }

  requestServerAnalysis = (): void => {
    const url = this.opts.analysisRequestUrl;
    if (
      !url ||
      this.synthetic ||
      this.ongoing ||
      this.hasFullComputerAnalysis() ||
      this.serverAnalysisInProgress ||
      this.serverAnalysisSubmitting
    )
      return;
    if (!this.opts.userId) {
      void confirm(i18n.site.youNeedAnAccountToDoThat, i18n.site.signIn, i18n.site.cancel).then(yes => {
        if (yes) window.location.href = '/login?referrer=' + encodeURIComponent(window.location.pathname);
      });
      return;
    }
    this.serverAnalysisSubmitting = true;
    this.settings.set('showStaticAnalysis', true);
    this.opts.watchAnalysis?.(true);
    this.redraw();
    void xhrTextRaw(url, { method: 'post' })
      .then(async res => {
        this.serverAnalysisSubmitting = false;
        if (res.ok) {
          this.serverAnalysisInProgress = !this.hasFullComputerAnalysis();
          this.redraw();
        } else {
          this.opts.watchAnalysis?.(this.serverAnalysisInProgress);
          const text = await res.text();
          if (text && !text.startsWith('<!DOCTYPE html>')) await alert(text);
          this.redraw();
        }
      })
      .catch(async err => {
        this.serverAnalysisSubmitting = false;
        this.opts.watchAnalysis?.(this.serverAnalysisInProgress);
        await alert(err instanceof Error ? err.message : String(err));
        this.redraw();
      });
  };

  userMove = async (orig: string, dest: string): Promise<void> => {
    const parent = this.node;
    this.justPlayed = orig;
    this.board.setInteraction({ mode: 'display' });
    const move = orig + dest;
    const choices =
      parent.state.variant === 'banqi'
        ? banqiRevealChoices(parent.fen, move)
        : parent.state.variant === 'jieqi'
          ? revealChoices(parent.state, move)
          : [];
    const reveal = choices.length
      ? await chooseReveal(choices, parent.state.turn, !this.notebook || parent.state.variant !== 'jieqi')
      : undefined;
    if (parent !== this.node || (choices.length && !reveal)) return this.reset();
    const captureChoices = parent.state.variant === 'jieqi' ? revealChoices(parent.state, move, true) : [];
    const captureReveal = captureChoices.length
      ? await chooseReveal(captureChoices, opposite(parent.state.turn), !this.notebook)
      : undefined;
    if (parent !== this.node || (captureChoices.length && !captureReveal)) return this.reset();
    this.sendMove(orig, dest, reveal, captureReveal);
  };

  sendMove = (orig: string, dest: string, reveal?: string, captureReveal?: string): void => {
    const move: AnaMove = {
      orig: storedStudyLocation(orig),
      reveal,
      captureReveal,
      dest: storedStudyLocation(dest),
      path: this.path,
    };
    if (this.practice) this.practice.onUserMove();
    this.socket.sendAnaMove(move);
  };

  onPremoveSet = () => {
    this.study?.onPremoveSet();
  };

  addNode(node: TreeNode, path: TreePath) {
    const existed = this.tree.pathExists(treePath.append(path, node.id));
    const newPath = this.tree.addNode(node, path);
    if (!newPath) {
      console.log("Can't addNode", node, path);
      return this.reset();
    }

    if (!existed) {
      if (this.study) this.study.privateMoves.add(node);
      else void this.idbTree.saveMoves();
    }
    const relayPath = this.study?.data.chapter.relayPath;
    this.finishMove(newPath, !!relayPath && relayPath === path);
  }

  finishMove(path: TreePath, forceVariation = false): void {
    if (forceVariation) this.forceVariation(path, true);
    else this.jump(path);
    this.redraw();
    const queuedUci = this.pvUciQueue.shift();
    if (queuedUci) this.playUci(queuedUci, this.pvUciQueue);
    else this.board.playPremove();
  }

  async deleteNode(path: TreePath): Promise<void> {
    if (this.notebook?.protected(path)) return;
    this.pendingDeletionPath(null);
    const node = this.tree.nodeAtPath(path);
    if (!node) return;
    const count = treeOps.countChildrenAndComments(node);
    if (
      (count.nodes >= 10 || count.comments > 0) &&
      !(await confirm(
        count.comments
          ? i18n.site.analysisDeleteMovesAndComments(
              i18n.site.analysisMoveCount(count.nodes),
              i18n.site.analysisCommentCount(count.comments),
            )
          : i18n.site.analysisDeleteMoves(i18n.site.analysisMoveCount(count.nodes)),
      ))
    )
      return;
    if (this.tree.findNode(path) !== node) return;
    const remove = () => {
      if (this.tree.findNode(path) !== node) return;
      this.commentForm.flush();
      this.tree.deleteNodeAt(path);
      if (treePath.contains(this.path, path)) this.userJump(treePath.init(path));
      else this.jump(this.path);
      if (!this.notebook) this.persistence.deleteNode(path);
      this.redraw();
    };
    if (this.notebook?.conditional(path)) await this.notebook.removeLine(path, remove);
    else {
      remove();
      if (this.notebook) await this.notebook.save();
    }
  }

  allowedEval(node: TreeNode = this.node): ClientEval | ServerEval | false | undefined {
    return (this.cevalEnabled() && node.ceval) || (this.settings.showStaticAnalysis && node.eval);
  }

  motifAllowed = (): boolean =>
    !this.opts.inGame && this.study?.isCevalAllowed() !== false && !this.retro?.isSolving();
  motifEnabled = (): boolean => this.motifAllowed();

  reorderSibling(path: TreePath, target: TreePath): void {
    if (this.notebook && (this.notebook.protected(path) || this.notebook.protected(target))) return;
    if (!this.persistence.canWrite()) return;
    if (this.study) {
      this.study.makeChange('reorderSibling', this.study.addChapterId({ path, target }));
    } else if (this.tree.reorderSibling(path, target)) {
      this.jump(this.path);
      this.setAutoShapes();
      void this.idbTree.saveMoves();
      this.redraw();
    }
  }

  promote(path: TreePath, toMainline: boolean): void {
    if (this.notebook) return;
    this.tree.promoteAt(path, toMainline);
    this.jump(path);
    this.persistence.promote(path, toMainline);
  }

  forceVariation(path: TreePath, force: boolean): void {
    if (this.notebook?.protected(path)) return;
    this.tree.forceVariationAt(path, force);
    this.jump(path);
    this.persistence.forceVariation(path, force);
  }

  visibleChildren(node = this.node): TreeNode[] {
    return treeOps
      .mainlineFirst(node.children)
      .filter(
        kid =>
          !kid.comp ||
          (this.settings.showStaticAnalysis && !this.retro?.hideComputerLine(kid)) ||
          (treeOps.contains(kid, this.node) && !this.retro?.forceCeval()),
      );
  }

  reset(): void {
    this.justPlayed = undefined;
    this.pvUciQueue = [];
    this.showGround();
    this.redraw();
  }

  encodeNodeFen(): FEN {
    return this.node.fen.replace(/\s/g, '_');
  }

  nextNodeBest() {
    return treeOps.withMainlineChild(this.node, (n: TreeNode) => validUci(n.eval?.best));
  }

  setAutoShapes = (): void => {
    if (!site.blindMode) this.board?.setMarks(computeAutoShapes(this), 'annotation');
  };

  private readonly onNewCeval = (ev: ClientEval, path: TreePath, isThreat?: boolean): void => {
    if (ev.cloud && this.ceval.engines.external) return;
    if (path === this.path && !isThreat && this.bookRequest && ev.fen === this.node.fen) {
      if (ev.cloud || !ev.bestmove) return;
      this.cancelBook();
      this.node.ceval = ev;
    }
    this.tree.updateAt(path, (node: TreeNode) => {
      if (node.fen !== ev.fen && !isThreat) return;

      if (isThreat) {
        const threat = ev as LocalEval;
        if (!node.threat || isFirstEvalBetter(threat, node.threat, this.ceval.search.multiPv))
          node.threat = threat;
      } else if (
        !node.ceval ||
        (this.practice && path === this.path && !ev.cloud) ||
        isFirstEvalBetter(ev, node.ceval, this.ceval.search.multiPv)
      ) {
        node.ceval = ev;
      } else if (!ev.cloud) {
        if (node.ceval?.cloud && this.ceval.isDeeper()) node.ceval = ev;
      }

      if (!isThreat) this.liveAnnotate?.onNewCeval(path, node, this.tree);

      if (path === this.path) {
        this.setAutoShapes();
        if (!isThreat) {
          this.retro?.onCeval();
          this.practice?.onCeval();
          this.study?.multiCloudEval?.onLocalCeval(this.tree.positionAt(path), ev);
          this.evalCache.onLocalCeval();
        }
        if (!(site.blindMode && this.retro)) this.redraw();
      }
    });
  };

  initCeval(mergeOpts?: Partial<CevalOpts>): void {
    const opts: CevalOpts = {
      variant: this.data.game.variant,
      initialFen: this.tree.root.fen,
      ruleset: this.tree.root.ruleset!,
      notationStyle: this.data.pref.notationStyle,
      emit: (ev, meta) => this.onNewCeval(ev, meta.path, meta.threatMode),
      onUciHover: this.setAutoShapes,
      redraw: this.redraw,
      externalEngines:
        this.data.externalEngines?.map(engine => ({
          ...engine,
          endpoint: this.opts.externalEngineEndpoint,
        })) || [],
      onSelectEngine: () => {
        this.initCeval();
        this.clearCeval();
        this.redraw();
      },
      hideErrors: this.isEmbed,
      ...mergeOpts,
      custom: mergeOpts?.custom ?? {
        search: () => ({
          multiPv: this.ceval.storedPv(),
          by: { depth: loadEngineSettings(this.variantKey).depth },
        }),
      },
    };
    if (this.ceval) this.ceval.init(opts);
    else this.ceval = new CevalCtrl(opts);
  }

  isCevalAllowed = () =>
    !this.opts.inGame &&
    !this.ongoing &&
    (!this.study || this.study.isCevalAllowed()) &&
    (this.synthetic || !playable(this.data)) &&
    !location.search.includes('evals=0');

  cevalEnabled = (enable?: boolean): boolean | 'force' => {
    const force = Boolean(this.practice || this.retro?.forceCeval());
    const unforcedState = this.cevalEnabledProp() && this.isCevalAllowed() && !this.ceval.wasUnloaded;

    if (enable === undefined) return force ? 'force' : unforcedState;
    if (!force) {
      this.showCevalProp(enable);
      this.cevalEnabledProp(enable);
    }
    if (enable && this.ceval.wasUnloaded) this.ceval.reset();
    if (enable !== unforcedState) {
      if (enable) this.startCeval();
      else {
        this.threatMode(false);
        this.cancelBook();
        this.ceval.reset();
      }
      this.setAutoShapes();
      this.ceval.showEnginePrefs(false);
      this.redraw();
    }
    return force ? 'force' : enable;
  };

  startCeval = () => {
    this.cancelBook();
    if (this.localAnalysis.running) return;
    if (!this.ceval.download) this.ceval.reset();
    if (!this.cevalEnabled() || this.node.outcome()) return;
    const lookup =
      this.variantKey === 'xiangqi' &&
      !this.isEmbed &&
      !this.threatMode() &&
      !this.practice &&
      !this.retro?.isSolving() &&
      !this.study?.hideMoves() &&
      this.isCevalAllowed() &&
      loadEngineSettings(this.variantKey).useCloud;
    const request = lookup ? (this.bookRequest = new AbortController()) : undefined;
    const started = this.ceval.start(this.path, this.nodeList, undefined, this.threatMode());
    if (request && started) {
      const search = this.ceval.lastStarted;
      const path = this.path;
      void this.book.get(this.tree.positionAt(path), this.nodeList, request.signal).then(result => {
        if (request.signal.aborted || this.bookRequest !== request) return;
        this.bookRequest = undefined;
        if (
          path === this.path &&
          search === this.ceval.lastStarted &&
          result?.available &&
          this.cevalEnabled() &&
          this.isCevalAllowed()
        ) {
          this.bookResult = result;
          this.ceval.reset();
          this.tree.updateAt(path, (node: TreeNode) => {
            const ev = cloudBookEval(result, node.fen);
            if (!ev) return;
            if (node.ceval?.cloud !== false) node.ceval = ev;
            this.liveAnnotate.onNewCeval(path, node, this.tree);
          });
          this.setAutoShapes();
        }
        this.redraw();
      });
    } else {
      this.cancelBook();
      if (this.study) this.evalCache.fetch(this.path, this.ceval.search.multiPv);
    }
  };

  clearCeval(): void {
    this.tree.removeCeval();
    this.evalCache.clear();
    this.startCeval();
  }

  showVariationArrows() {
    if (!this.allowLines() || !this.settings.showVariationArrows) return false;
    return Boolean(this.node.children.filter(x => !x.comp || this.settings.showStaticAnalysis).length);
  }

  showEvaluation() {
    return this.settings.showStaticAnalysis || (this.cevalEnabled() && this.isCevalAllowed());
  }

  isWorkspace = (): boolean => !this.isEmbed && !this.study?.relay;

  sideDrawerOpen = (): boolean => (this.study ? this.study.vm.sideDrawerOpen() : this.localSideDrawerOpen());

  leftPanelCollapsed = (): boolean =>
    this.study ? this.study.vm.leftPanelCollapsed() : this.localLeftPanelCollapsed();

  underboardCollapsed = (): boolean =>
    this.study ? this.study.vm.underboardCollapsed() : this.localUnderboardCollapsed();

  toggleSideDrawer = (open?: boolean): void => {
    if (this.study) {
      this.study.toggleSideDrawer(open);
      return;
    }
    this.localSideDrawerOpen(open ?? !this.localSideDrawerOpen());
    this.redraw();
    this.focusDrawerControl();
  };

  focusDrawerControl = (): void => {
    document
      .querySelector<HTMLButtonElement>(
        this.sideDrawerOpen() ? '.study__drawer-close' : '.study__drawer-toggle',
      )
      ?.focus({ preventScroll: true });
  };

  toggleLeftPanel = (collapsed?: boolean): void => {
    if (this.study) {
      this.study.toggleLeftPanel(collapsed);
      return;
    }
    this.localLeftPanelCollapsed(collapsed ?? !this.localLeftPanelCollapsed());
    this.redraw();
    requestAnimationFrame(() => dispatchChessgroundResize());
  };

  toggleUnderboard = (collapsed?: boolean): void => {
    if (this.study) {
      this.study.toggleUnderboard(collapsed);
      return;
    }
    this.localUnderboardCollapsed(collapsed ?? !this.localUnderboardCollapsed());
    this.redraw();
    requestAnimationFrame(() => dispatchChessgroundResize());
  };

  openWorkspaceModal = (modal: WorkspaceModal): void => {
    if (this.study && modal !== 'import') {
      this.study.openModal(modal);
      return;
    }
    this.activeWorkspaceModal(modal);
    this.localSideDrawerOpen(false);
    this.redraw();
  };

  closeWorkspaceModal = (): void => {
    if (this.study) {
      this.study.closeModal();
      return;
    }
    if (this.activeWorkspaceModal() === 'import') this.pgnImportInput.cancelRead();
    this.activeWorkspaceModal(null);
    this.inlineTitleTarget = undefined;
    this.redraw();
  };

  openInlineTitle = (path: TreePath, commentId?: string): void => {
    if (this.study) this.study.openInlineTitle(path, commentId);
    else if (this.opts.inGame) {
      this.inlineTitleTarget = { chapterId: this.persistence.scopeId(), path, commentId };
      this.activeWorkspaceModal('inlineTitle');
      this.redraw();
    }
  };

  focusComment = (path?: TreePath): void => {
    if (this.study) this.study.focusComment(path);
    else if (this.opts.inGame) {
      this.userJump(path ?? this.path);
      this.commentForm.start(this.persistence.scopeId(), this.path, this.node);
      this.redraw();
      requestAnimationFrame(() => document.getElementById('comment-text')?.focus());
    }
  };

  showMoveGlyphs = (): boolean =>
    this.isWorkspace() || (!!this.study && !this.study.relay) || this.settings.showStaticAnalysis;

  showMoveAnnotations = (): boolean =>
    this.settings.showMoveAnnotationsOnBoard && !this.retro?.isSolving() && this.showMoveGlyphs();

  showEvalGauge(): boolean {
    return this.settings.showGauge && displayColumns() > 1 && this.showEvaluation() && this.isCevalAllowed();
  }

  showCeval = (show?: boolean) => {
    const barMode = this.activeControlMode();
    if (show === undefined) return displayColumns() > 1 || barMode === 'ceval' || barMode === 'practice';
    this.ceval.showEnginePrefs(false);
    this.showCevalProp(show);
    if (show) this.cevalEnabled(true);
    return show;
  };

  activeControlMode = () =>
    this.practice ? 'practice' : this.retro ? 'retro' : this.showCevalProp() ? 'ceval' : false;

  activeControlBarTool() {
    return this.actionMenu() ? 'action-menu' : this.explorer.enabled() ? 'opening-explorer' : false;
  }

  allowLines() {
    const chap = this.study?.data.chapter;
    return (
      !chap?.practice && chap?.conceal === undefined && !this.study?.gamebookPlay && !this.retro?.isSolving()
    );
  }

  toggleDiscloseOf(path = treePath.init(this.path)) {
    const disclose = this.idbTree.discloseOf(this.tree.nodeAtPath(path), this.tree.pathIsMainline(path));
    if (disclose) this.idbTree.setCollapsed(path, disclose === 'expanded');
    return Boolean(disclose);
  }

  toggleThreatMode = (v = !this.threatMode()) => {
    if (this.variantKey === 'banqi' || v === this.threatMode()) return;
    if (this.node.check() || !this.showEvaluation()) return;
    if (!this.cevalEnabled()) return;
    this.threatMode(v);
    if (this.threatMode()) this.leavePractice();
    this.setAutoShapes();
    this.startCeval();
    this.redraw();
  };

  toggleActionMenu = () => {
    if (!this.actionMenu() && this.explorer.enabled()) this.explorer.toggle();
    this.actionMenu.toggle();
  };

  toggleRetro = (): void => {
    if (this.retro) this.retro = undefined;
    else {
      this.closeTools();
      startRetro(this);
    }
    this.setAutoShapes();
  };

  toggleExplorer = (): void => {
    if (!this.explorer.allowed()) return;
    if (!this.explorer.enabled()) {
      this.retro = undefined;
      this.actionMenu(false);
    }
    this.explorer.toggle();
  };

  togglePractice = (enable = !this.practice) => {
    if (enable === !!this.practice) return;
    if (enable) {
      if (!this.isCevalAllowed()) return;
      this.closeTools();
      this.threatMode(false);
      this.practice = makePractice(this);
      this.initCeval({ custom: this.practice.customCeval });
      this.setAutoShapes();
    } else this.leavePractice();
    if (this.cevalEnabled()) this.startCeval();
  };

  private leavePractice(): void {
    if (!this.practice) return;
    this.practice = undefined;
    this.initCeval();
    this.showGround();
  }

  gamebookPlay = (): GamebookPlayCtrl | undefined => this.study?.gamebookPlay;

  isGamebook = (): boolean => !!this.study?.data.chapter.gamebook;

  private readonly closeTools = () => {
    this.retro = undefined;
    this.leavePractice();
    if (this.explorer.enabled()) this.explorer.toggle();
    this.actionMenu(false);
  };

  withBoard = <A>(f: (board: BoardView) => A): A | undefined =>
    this.board && this.cgVersion.js === this.cgVersion.dom ? f(this.board) : undefined;

  hasFullComputerAnalysis = (): boolean => {
    return this.study
      ? Object.keys(this.mainline[0].eval || {}).length > 0
      : Boolean(this.data.analysis && !this.data.analysis.partial && !this.serverAnalysisInProgress);
  };

  mergeAnalysisData(data: ServerEvalData) {
    if (this.study && this.study.data.chapter.id !== data.ch) return;
    const tree = completeNode(data.tree);
    this.tree.merge(tree);
    this.data.tree = this.tree.root;
    treeOps.mainlineNodeList(this.tree.root).forEach(this.ensureServerEvalNodes);
    this.data.analysis = data.analysis;
    if (data.analysis) {
      data.analysis.partial =
        data.complete === undefined
          ? !!treeOps.findInMainline(tree, this.partialAnalysisCallback)
          : !data.complete;
      this.serverAnalysisInProgress = data.analysis.partial;
      this.opts.watchAnalysis?.(data.analysis.partial);
    }
    if (data.division) this.data.game.division = data.division;
    if (this.retro) this.retro.onMergeAnalysisData();
    pubsub.emit('analysis.server.progress', this.data);
    this.redraw();
  }

  partialAnalysisCallback(n: TreeNode) {
    return !n.eval && !!n.children.length && n.ply <= 300 && n.ply > 0;
  }

  private readonly canEvalGet = (): boolean =>
    Boolean(this.opts.study) &&
    !this.ceval.engines.external &&
    this.variantKey === 'xiangqi' &&
    loadEngineSettings(this.variantKey).useCloud;

  private readonly instanciateEvalCache = () => {
    if (this.evalCache) this.evalCache.destroy();
    this.evalCache = new EvalCache({
      getPosition: (path = this.path) =>
        this.tree?.pathExists(path) ? this.tree.positionAt(path) : undefined,
      canGet: this.canEvalGet,
      canPut: () => Boolean(this.ceval?.isCacheable && this.canEvalGet()),
      getNode: () => this.node,
      send: this.opts.socketSend,
      receive: this.onNewCeval,
      upgradable: this.evalCache?.upgradable(),
    });
  };

  playUci = (uci: Uci, uciQueue?: Uci[]) => {
    this.pvUciQueue = uciQueue ?? [];
    const [from, to] = coordinateMove(uci);
    if (this.board.allowsMove(from, to)) void this.userMove(from, to);
  };

  playUciList(uciList: Uci[]): void {
    this.pvUciQueue = uciList;
    const firstUci = this.pvUciQueue.shift();
    if (firstUci) this.playUci(firstUci, this.pvUciQueue);
  }

  explorerMove = (uci: Uci): void => {
    this.playUci(uci);
  };

  playBestMove(): void {
    const uci = this.bookResult?.moves[0]?.move ?? this.node.ceval?.pvs[0]?.moves[0] ?? this.nextNodeBest();
    if (uci) this.playUci(uci);
  }

  pluginMove = (orig: string, dest: string): void => {
    if (this.board.allowsMove(orig, dest)) void this.userMove(orig, dest);
  };

  handleArrowKey = (arrowKey: ArrowKey): void => {
    if (arrowKey === 'ArrowUp') {
      if (this.fork.select('prev')) this.setAutoShapes();
      else this.navigate.first();
    } else if (arrowKey === 'ArrowDown') {
      if (this.fork.select('next')) this.setAutoShapes();
      else this.navigate.last();
    } else if (arrowKey === 'ArrowLeft') this.navigate.prev();
    else if (arrowKey === 'ArrowRight') this.navigate.next();
    this.redraw();
  };

  private readonly pluginUpdate = (fen: FEN) => {
    // If controller and chessground board states differ, ignore this update. Once the chessground
    // state is updated to match, pluginUpdate will be called again.
    if (
      !this.board ||
      !fen.startsWith(positionToFen(this.board.position(), this.board.getDefinition()).split(' ')[0])
    )
      return;
    this.keyboardMove?.update({ fen, canMove: true, board: this.board });
  };

  showBestMoveArrows = () => this.settings.showBestMoveArrows && !this.retro?.hideComputerLine(this.node);

  private readonly resetAutoShapes = () => {
    if (
      this.showBestMoveArrows() ||
      this.settings.showMoveAnnotationsOnBoard ||
      this.settings.showVariationArrows ||
      (this.motifEnabled() && this.motif.any())
    )
      this.setAutoShapes();
    else this.board?.setMarks([], 'annotation');
  };

  private readonly ensureServerEvalNodes = (node: TreeNode) => {
    if (node.eval && !node.eval.knodes && this.data.analysis?.nodesPerMove)
      node.eval.knodes = this.data.analysis.nodesPerMove / 1000;
  };
  private async mergeIdbThenShowTreeView(acceptDraft = false) {
    const tree = this.tree;
    const restored = await this.idbTree.merge();
    if (tree !== this.tree) return;
    const migratedPath = this.idbTree.consumeMigratedPath();
    if (restored) {
      this.data.tree = restored;
      this.tree = makeTree(restored);
      const path =
        migratedPath !== undefined &&
        this.tree.pathExists(migratedPath) &&
        (this.requestInitialPly === undefined ||
          this.tree.nodeAtPath(migratedPath).ply === this.requestInitialPly)
          ? migratedPath
          : this.requestInitialPly !== undefined
            ? treeOps.takePathWhile(treeOps.mainlineNodeList(restored), n => n.ply <= this.requestInitialPly!)
            : this.tree.longestValidPath(this.path);
      this.jump(path);
    } else if (migratedPath && this.requestInitialPly === undefined && this.tree.pathExists(migratedPath)) {
      this.jump(migratedPath);
    }
    if (acceptDraft && this.draftName) {
      const current = this.tree;
      const saved = Boolean(restored) || (await this.idbTree.saveMoves());
      if (current !== this.tree) return;
      if (saved) {
        window.history.replaceState(
          null,
          '',
          draftUrl(this.variantKey, current.root.fen, this.draftName, this.bottomColor()),
        );
        this.handoff = false;
      }
    }
    this.treeView.hidden = false;
    this.idbTree.revealNode();
    this.redraw();
  }
}
