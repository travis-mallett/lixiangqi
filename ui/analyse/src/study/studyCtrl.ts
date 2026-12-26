import { prop, defined } from 'lib';
import { debounce, throttle, throttlePromiseDelay } from 'lib/async';
import { dispatchChessgroundResize } from 'lib/boardResize';
import { displayColumns } from 'lib/device';
import { oppositeSide as opposite } from 'lib/game/xiangqi';
import { pubsub } from 'lib/pubsub';
import { storedMap } from 'lib/storage';
import { completeNode } from 'lib/tree/node';
import { path as treePath, ops as treeOps } from 'lib/tree/tree';
import type { Glyph, Shape, TreeComment, TreeNode, TreeNodeLite, TreePath } from 'lib/tree/types';
import { alert } from 'lib/view';

import type { CommentForm } from '../annotations/commentForm';
import type { GlyphForm } from '../annotations/glyphForm';
import type AnalyseCtrl from '../ctrl';
import type LocalAnalysis from '../evalChart/localAnalysis';
import {
  clearSourceGameEvals,
  matchesSourceGame,
  snapshotSourceGame,
  type SourceGameLine,
} from '../evalChart/sourceGameAnalysis';
import type { EvalHitMulti, EvalHitMultiArray } from '../interfaces';
import { StudyShare } from '../pgn/share';
import type { StudySocketSendParams } from '../socket';
import { studyMarks } from './boardMarks';
import { DescriptionCtrl } from './description';
import GamebookPlayCtrl from './gamebook/gamebookPlayCtrl';
import type { GamebookOverride } from './gamebook/interfaces';
import type {
  StudyVm,
  Tab,
  ToolTab,
  StudyModal,
  RightRailTab,
  ReloadData,
  WithWhoAndPos,
  WithWhoAndChap,
  WithWho,
  WithPosition,
  TagArray,
  StudyTour,
  ChapterId,
  ServerNodeMsg,
  ServerClockMsg,
  ChapterPreview,
  StudyDataFromServer,
  StudyData,
  ChapterPreviewFromServer,
  ChapterSelect,
} from './interfaces';
import { MultiBoardCtrl } from './multiBoard';
import { MultiCloudEval } from './multiCloudEval';
import { NotifCtrl } from './notif';
import type { RelayData } from './relay/interfaces';
import RelayCtrl from './relay/relayCtrl';
import StudyChaptersCtrl, { ChapterReload, isFinished } from './studyChapters';
import { StudyForm } from './studyForm';
import studyKeyboard from './studyKeyboard';
import { StudyMemberCtrl } from './studyMembers';
import { SearchCtrl } from './studySearch';
import * as xhr from './studyXhr';
import TopicsCtrl from './topics';

interface Handlers {
  path(d: WithWhoAndPos): void;
  addNode(d: ServerNodeMsg): void;
  deleteNode(d: WithWhoAndPos): void;
  reorderSibling(d: WithWhoAndPos & { target: string }): void;
  promote(d: WithWhoAndPos & { toMainline: boolean }): void;
  liking(d: WithWho & { l: { likes: number; me: boolean } }): void;
  shapes(d: WithWhoAndPos & { s: Shape[] }): void;
  members(d: Record<string, { user: { name: string; id: string }; role: 'r' | 'w' }>): void;
  setComment(d: WithWhoAndPos & { c: TreeComment; titleOnly?: boolean }): void;
  deleteComment(d: WithWhoAndPos & { id: string }): void;
  glyphs(d: WithWhoAndPos & { g: Glyph[] }): void;
  clock(d: ServerClockMsg): void;
  forceVariation(d: WithWhoAndPos & { force: boolean }): void;
  chapters(d: ChapterPreviewFromServer[]): void;
  reload(d: { reason?: 'overweight' }): void;
  changeChapter(d: WithWhoAndPos): void;
  reloadStudy(d: WithWho): void;
  descChapter(d: WithWhoAndChap & { desc?: string }): void;
  descStudy(d: WithWho & { desc?: string }): void;
  setTopics(d: WithWho & { topics: string[] }): void;
  addChapter(d: WithWhoAndPos & { s: boolean }): void;
  conceal(d: WithPosition & { ply: Ply }): void;
  setTags(d: WithWhoAndChap & { tags: TagArray[] }): void;
  validationError(d: { error: string }): void;
  error(msg: string): void;
  evalHitMulti(e: EvalHitMulti | EvalHitMultiArray): void;
}

// data.position.path represents the server state
// ctrl.path is the client state
export default class StudyCtrl {
  relayRecProp = prop(false);
  nonRelayRecMapProp = storedMap<boolean>('study.rec', 100, () => true);
  chapterFlipMapProp = storedMap<boolean>('chapter.flip', 400, () => false);
  arrowHistory: Shape[][] = [];
  data: StudyData;
  vm: StudyVm;
  notif: NotifCtrl;
  members: StudyMemberCtrl;
  chapters: StudyChaptersCtrl;
  private readonly chapterReload = new ChapterReload();
  relay?: RelayCtrl;
  multiCloudEval?: MultiCloudEval;
  multiBoard: MultiBoardCtrl;
  form: StudyForm;
  commentForm: CommentForm;
  glyphForm: GlyphForm;
  topics: TopicsCtrl;
  localAnalysis: LocalAnalysis;
  share: StudyShare;
  studyDesc: DescriptionCtrl;
  chapterDesc: DescriptionCtrl;
  search: SearchCtrl;
  gamebookPlay?: GamebookPlayCtrl;
  private sourceGameLine: SourceGameLine = [];

  constructor(
    data: StudyDataFromServer,
    readonly ctrl: AnalyseCtrl,
    relayData?: RelayData,
  ) {
    this.data = data;
    if (data.chapter.serverEval?.sourceGame)
      this.sourceGameLine = snapshotSourceGame(treeOps.mainlineNodeList(ctrl.tree.root));
    this.notif = new NotifCtrl(ctrl.redraw);
    const isManualChapter = data.chapter.id !== data.position.chapterId;
    const sticked =
      data.features.sticky && !ctrl.initialPath && ctrl.requestInitialPly === undefined && !isManualChapter;
    this.vm = {
      loading: false,
      tab: prop<Tab>(!relayData && data.chapters?.[1] ? 'chapters' : 'members'),
      toolTab: prop<ToolTab>(relayData ? 'multiBoard' : 'tags'),
      activeModal: prop<StudyModal | null>(null),
      inlineTitleTarget: undefined,
      rightRailTab: prop<RightRailTab>('comment'),
      sideDrawerOpen: prop(false),
      lessonGuideOpen: prop(false),
      leftPanelCollapsed: prop(false),
      underboardCollapsed: prop(false),
      chapterId: sticked ? data.position.chapterId : data.chapter.id,
      // path is at ctrl.path
      mode: {
        sticky: sticked,
        write: relayData ? this.relayRecProp() : this.nonRelayRecMapProp(data.id),
      },
      // how many events missed because sync=off
      behind: 0,
      // how stale is the study
      updatedAt: Date.now() - data.secondsSinceUpdate * 1000,
      gamebookOverride: undefined,
    };

    this.members = new StudyMemberCtrl({
      initDict: data.members,
      myId: ctrl.opts.userId,
      ownerId: data.ownerId,
      send: this.send,
      tab: this.vm.tab,
      startTour: this.startTour,
      notif: this.notif,
      onBecomingContributor: () => (this.vm.mode.write = !relayData || this.relayRecProp()),
      admin: data.admin,
      redraw: ctrl.redraw,
    });
    this.chapters = new StudyChaptersCtrl(
      data.chapters!,
      this.send,
      defined(relayData),
      () => this.setTab('chapters'),
      chapterId => xhr.chapterConfig(data.id, chapterId),
      this.ctrl,
    );
    this.multiCloudEval = this.isCevalAllowed()
      ? new MultiCloudEval(this.redraw, this.chapters.list, this.send)
      : undefined;
    if (relayData) this.relay = new RelayCtrl(this, relayData);
    this.multiBoard = new MultiBoardCtrl(this.chapters.list, this.relay, this.multiCloudEval, this.redraw);
    this.form = new StudyForm(
      (d, isNew) => {
        this.send('editStudy', d);
        if (isNew && ctrl.mainline.length === 1 && !data.chapter.setup.fromFen && !this.relay) {
          this.chapters.newForm.openInitial();
        }
      },
      () => data,
      this.redraw,
      this.relay,
    );
    this.commentForm = ctrl.commentForm;
    this.glyphForm = ctrl.glyphForm;
    this.studyDesc = new DescriptionCtrl(
      data.description,
      t => {
        data.description = t;
        return () => this.send('descStudy', t);
      },
      this.redraw,
    );
    this.chapterDesc = new DescriptionCtrl(
      data.chapter.description,
      t => {
        data.chapter.description = t;
        const id = data.chapter.id;
        return () => this.send('descChapter', { id, desc: t });
      },
      this.redraw,
    );

    this.localAnalysis = ctrl.localAnalysis;

    this.search = new SearchCtrl(
      this.relay?.fullRoundName() || data.name,
      this.chapters.list,
      this.setChapter,
      this.redraw,
    );

    this.topics = new TopicsCtrl(
      topics => this.send('setTopics', topics),
      () => data.topics || [],
      this.redraw,
    );

    this.share = new StudyShare(
      data,
      this.currentChapter,
      this.currentNode,
      this.onMainline,
      this.bottomColor,
      this.relay,
      this.redraw,
    );

    if (this.vm.mode.sticky && !this.isGamebookPlay()) this.ctrl.userJump(this.data.position.path);
    else if (
      this.data.chapter.relayPath &&
      !defined(this.ctrl.requestInitialPly) &&
      !(this.relay && !this.multiBoard.showResults())
    )
      this.ctrl.userJump(this.data.chapter.relayPath);

    this.configureAnalysis();

    this.ctrl.flipped = this.chapterFlipMapProp(this.data.chapter.id);
    if (this.members.canContribute()) this.form.openIfNew();

    this.instantiateGamebookPlay();

    studyKeyboard(this);

    window.addEventListener('popstate', () => window.location.reload());
  }

  send = this.ctrl.socket.send;
  redraw = this.ctrl.redraw;

  startTour = async () => {
    const [tour] = await Promise.all([
      site.asset.loadEsm<StudyTour>('analyse.study.tour'),
      site.asset.loadCssPath('bits.shepherd'),
    ]);

    tour.study(this.ctrl);
  };

  setTab = (tab: Tab) => {
    if (tab === 'chapters') this.chapters.scroller.request('instant');
    this.vm.tab(tab);
    this.redraw();
  };

  openModal = (modal: StudyModal) => {
    this.vm.activeModal(modal);
    this.vm.sideDrawerOpen(false);
    this.redraw();
  };

  openInlineTitle = (path: TreePath, commentId?: string) => {
    if (!this.vm.mode.write || !this.members.canContribute()) return;
    this.ctrl.userJump(path);
    this.vm.inlineTitleTarget = {
      chapterId: this.vm.chapterId,
      path,
      commentId: commentId ?? this.commentForm.titleComment(this.ctrl.tree.nodeAtPath(path))?.id,
    };
    this.vm.activeModal('inlineTitle');
    this.redraw();
  };

  closeModal = () => {
    this.vm.activeModal(null);
    this.vm.inlineTitleTarget = undefined;
    this.redraw();
  };

  focusComment = (path?: TreePath) => {
    const targetPath = path ?? this.ctrl.path;
    const node = this.ctrl.tree.nodeAtPath(targetPath);
    this.vm.rightRailTab('comment');
    this.commentForm.start(this.vm.chapterId, targetPath, node);
    this.redraw();
    requestAnimationFrame(() => {
      const panel = document.getElementById('panel-comments');
      if (panel) {
        panel.classList.add('highlight');
        window.setTimeout(() => panel.classList.remove('highlight'), 700);
      }
      document.getElementById('comment-text')?.focus();
    });
  };

  focusLessonHint = (path: TreePath) => {
    this.ctrl.userJump(path);
    this.vm.rightRailTab('hint');
    this.redraw();
    requestAnimationFrame(() => {
      document.getElementById('lesson-field-text')?.focus();
    });
  };

  toggleSideDrawer = (open?: boolean) => {
    this.vm.sideDrawerOpen(open ?? !this.vm.sideDrawerOpen());
    this.redraw();
    this.ctrl.focusDrawerControl();
  };

  toggleLeftPanel = (collapsed?: boolean) => {
    this.vm.leftPanelCollapsed(collapsed ?? !this.vm.leftPanelCollapsed());
    this.redraw();
    requestAnimationFrame(() => dispatchChessgroundResize());
  };

  toggleUnderboard = (collapsed?: boolean) => {
    this.vm.underboardCollapsed(collapsed ?? !this.vm.underboardCollapsed());
    this.redraw();
    requestAnimationFrame(() => dispatchChessgroundResize());
  };

  currentChapter = (): ChapterPreview => this.chapters.list.get(this.vm.chapterId)!;

  readonly privateMoves = new WeakSet<TreeNodeLite>();

  isChapterOwner = (): boolean => this.ctrl.opts.userId === this.data.chapter.ownerId;

  isWriting = (): boolean => this.vm.mode.write && !this.isGamebookPlay();

  private readonly updateShapes = (shapes: Shape[]) => {
    this.ctrl.tree.setShapes(shapes, this.ctrl.path);
    this.makeChange(
      'shapes',
      this.addChapterId({
        path: this.ctrl.path,
        shapes,
      }),
    );
  };

  undoShapeChange = () => {
    if (!this.vm.mode.write) return;
    const last = this.arrowHistory.pop();
    if (!last) return;
    this.updateShapes(last);
    this.ctrl.withBoard(board => board.setMarks(studyMarks(last)));
  };

  makeChange = <K extends keyof StudySocketSendParams>(
    event: K,
    ...args: Parameters<StudySocketSendParams[K]>
  ): boolean => {
    if (this.isWriting()) {
      this.send(event, ...args);
      return true;
    }
    return (this.vm.mode.sticky = false);
  };

  addChapterId = <T>(req: T): T & { ch: ChapterId } => ({
    ...req,
    ch: this.vm.chapterId,
  });

  isGamebookPlay = () =>
    this.data.chapter.gamebook &&
    this.vm.gamebookOverride !== 'analyse' &&
    (this.vm.gamebookOverride === 'play' || !this.members.canContribute());

  configureAnalysis = () => {
    const canContribute = this.members.canContribute();
    // unwrite if member lost privileges
    this.vm.mode.write = this.vm.mode.write && canContribute;
    pubsub.emit('chat.writeable', this.data.features.chat);
    // official broadcasts cannot have local mods
    pubsub.emit('chat.permissions', { local: canContribute && !this.relay?.isOfficial() });
    pubsub.emit('voiceChat.toggle', this.data.features.chat && !!this.members.myMember() && !this.relay);
    this.ctrl.explorer.allowed(
      this.data.chapter.features.explorer && this.ctrl.tree.root.state.variant === 'xiangqi',
    );
    this.ctrl.explorer.setNode();
  };

  isCevalAllowed = () =>
    (!this.relay?.tourShow() || site.blindMode) &&
    !this.isGamebookPlay() &&
    (this.data.chapter.features.computer || this.data.chapter.practice);

  onReload = (d: ReloadData) => {
    const s = d.study;
    const prevPath = this.ctrl.path;
    const sameChapter = this.data.chapter.id === s.chapter.id;
    // Reloads merge local variations, but source scores must come from the new
    // response so an edited chapter cannot recover an outdated overlay.
    clearSourceGameEvals(this.ctrl.tree.root);
    const changeInChapterOrientation =
      sameChapter && // changes on orientation are only relevant for the same chapter
      this.data.chapter.setup.orientation !== s.chapter.setup.orientation;
    this.vm.mode.sticky =
      (this.vm.mode.sticky && s.features.sticky) || (!this.data.features.sticky && s.features.sticky);
    if (this.vm.mode.sticky) this.vm.behind = 0;
    this.data.position = s.position;
    this.data.name = s.name;
    this.data.flair = s.flair;
    this.data.visibility = s.visibility;
    this.data.features = s.features;
    this.data.settings = s.settings;
    this.data.chapter = s.chapter;
    this.data.likes = s.likes;
    this.data.liked = s.liked;
    this.data.description = s.description;
    this.chapterDesc.set(this.data.chapter.description);
    this.studyDesc.set(this.data.description);
    document.title = this.relay?.fullRoundName() ?? this.data.name;
    this.members.dict(s.members);
    if (s.chapters) {
      this.chapters.loadFromServer(s.chapters);
      this.chapters.scroller.request('smooth');
    }
    if (
      (this.vm.mode.sticky || (s.chapters && !this.vm.justSetChapterId)) &&
      this.chapters.list.get(s.chapter.id)
    )
      this.vm.chapterId = s.chapter.id;
    if (changeInChapterOrientation) this.chapterFlipMapProp(this.data.chapter.id, false);
    this.ctrl.flipped = this.chapterFlipMapProp(this.data.chapter.id);

    const merge = !this.vm.mode.write && sameChapter;
    this.sourceGameLine = s.chapter.serverEval?.sourceGame
      ? snapshotSourceGame(treeOps.mainlineNodeList(d.analysis.tree))
      : [];
    // Retire the old chapter's pending move and hints before userJump can run them on the new tree.
    this.ctrl.practice = undefined;
    this.ctrl.reloadData(d.analysis, merge);
    this.invalidateSourceGameAnalysis();
    this.vm.gamebookOverride = undefined;
    this.configureAnalysis();
    this.vm.loading = false;

    this.instantiateGamebookPlay();

    let nextPath: TreePath;

    if (this.vm.mode.sticky) {
      nextPath =
        (this.vm.justSetChapterId === this.vm.chapterId && this.chapters.localPaths[this.vm.chapterId]) ||
        this.data.position.path;
    } else {
      nextPath = sameChapter
        ? prevPath
        : this.relay && !this.multiBoard.showResults()
          ? treePath.root
          : this.data.chapter.relayPath || this.chapters.localPaths[this.vm.chapterId] || treePath.root;
    }

    // path could be gone (because of subtree deletion), go as far as possible
    this.ctrl.userJump(this.ctrl.tree.longestValidPath(nextPath));

    this.vm.justSetChapterId = undefined;

    if (s.chapter.practice) this.ctrl.togglePractice(true);
    this.localAnalysis.reset();
    this.commentForm.onSetPath(this.data.chapter.id, this.ctrl.path, this.ctrl.node);
    this.redraw();
    this.ctrl.startCeval();
    this.updateHistoryAndAddressBar();
  };

  xhrReload = throttlePromiseDelay(
    () => 400,
    /* `callback` runs immediately after the xhr, and is not affected by the delay */
    (immediateCallback: () => void = () => {}) => {
      this.vm.loading = true;
      const { chapterId, withChapters } = this.chapterReload.take(this.vm.chapterId, this.vm.mode.sticky);
      return xhr
        .reload('study', this.data.id, chapterId, withChapters)
        .then(this.onReload, site.reload)
        .then(immediateCallback);
    },
  );

  onSetPath = throttle(300, (path: TreePath) => {
    if (this.vm.mode.sticky && path !== this.data.position.path)
      this.makeChange('setPath', this.addChapterId({ path }));
  });

  currentNode = () => this.ctrl.node;
  onMainline = () => this.ctrl.tree.pathIsMainline(this.ctrl.path);
  bottomColor = (): 'red' | 'black' =>
    this.ctrl.flipped ? opposite(this.data.chapter.setup.orientation) : this.data.chapter.setup.orientation;

  instantiateGamebookPlay = () => {
    this.gamebookPlay?.destroy();
    if (!this.isGamebookPlay()) return (this.gamebookPlay = undefined);
    // ensure all original nodes have a gamebook entry,
    // so we can differentiate original nodes from user-made ones
    treeOps.updateAll(this.ctrl.tree.root, n => {
      n.gamebook = n.gamebook || {};
      if (n.shapes) n.gamebook.shapes = n.shapes.slice(0);
    });
    if (this.gamebookPlay?.chapterId === this.vm.chapterId) return;
    this.gamebookPlay = new GamebookPlayCtrl(this.ctrl, this.vm.chapterId, this.redraw);
    this.vm.mode.sticky = false;
    return undefined;
  };

  onBoardMarksChange = (shapes: Shape[]) => {
    if (this.vm.mode.write) {
      this.arrowHistory.push(this.ctrl.node.shapes?.slice() ?? []);
      this.updateShapes(shapes);
    }
    this.gamebookPlay?.onShapeChange(shapes);
  };

  wrongChapter = (serverData: WithPosition & { s?: boolean }): boolean => {
    // #TODO why vm.chapterId when we have data.chapter.id?
    if (serverData.p.chapterId !== this.vm.chapterId) {
      // sticky should really be on the same chapter
      if (this.vm.mode.sticky && serverData.s) this.xhrReload();
      return true;
    }
    return false;
  };

  setMemberActive = (who?: { u: string }) => {
    who && this.members.setActive(who.u);
    this.vm.updatedAt = Date.now();
  };

  withPosition = <T>(obj: T): T & { ch: string; path: string } => ({
    ...obj,
    ch: this.vm.chapterId,
    path: this.ctrl.path,
  });

  likeToggler = debounce(() => this.send('like', { liked: this.data.liked }), 1000);

  setChapter = async (idOrNumber: ChapterId | number, force?: boolean): Promise<boolean> => {
    const id = this.chapters.list.get(idOrNumber)?.id;
    if (!id) {
      console.warn(`Chapter ${idOrNumber} not found`);
      return false;
    }
    const componentCallbacks = (id: ChapterId) => {
      this.relay?.onChapterChange(id);
    };
    this.chapterReload.cancelFocus();
    const alreadySet = id === this.vm.chapterId && !force;
    if (alreadySet) {
      componentCallbacks(this.data.chapter.id);
      this.redraw();
      return true;
    }
    this.chapters.scroller.request('smooth');
    this.localAnalysis.reset();
    this.chapterDesc.flush();
    this.studyDesc.flush();
    this.commentForm.flush();
    this.gamebookPlay?.destroy();
    this.vm.justSetChapterId = id;
    if (this.vm.mode.sticky && this.makeChange('setChapter', id)) {
      this.vm.loading = true;
      this.relay?.onChapterChange(id);
      this.redraw();
    } else {
      // not sticky, not sending the chapter change to the server
      // so we need to apply the change locally immediately
      // instead of awaiting the server chapter change event
      this.vm.mode.sticky = false;
      if (!this.vm.behind) this.vm.behind = 1;
      this.vm.chapterId = id;
      this.chapters.scroller.request('smooth'); // sticky scroll request is set in `changeChapter`
      await this.xhrReload(() => componentCallbacks(id));
    }
    if (displayColumns() > 2) window.scrollTo(0, 0);
    return true;
  };

  chapterSelect: ChapterSelect = {
    is: (idOrNumber: ChapterId | number) => defined(this.chapters.list.get(idOrNumber)),
    set: this.setChapter,
    get: () => this.data.chapter.id,
  };

  private readonly deltaChapter = (delta: number): ChapterPreview | undefined => {
    const chs = this.chapters.list.all();
    const i = chs.findIndex(ch => ch.id === this.vm.chapterId);
    return i < 0 ? undefined : chs[i + delta];
  };
  prevChapter = () => this.deltaChapter(-1);
  nextChapter = () => this.deltaChapter(1);
  hasNextChapter = () => {
    const chs = this.chapters.list.all();
    return chs[chs.length - 1].id !== this.vm.chapterId;
  };

  isUpdatedRecently = () => Date.now() - this.vm.updatedAt < 300 * 1000;
  toggleLike = () => {
    this.data.liked = !this.data.liked;
    this.redraw();
    this.likeToggler();
  };
  position = () => this.data.position;
  canJumpTo = (path: TreePath) =>
    this.gamebookPlay
      ? this.gamebookPlay.canJumpTo(path)
      : this.data.chapter.conceal === undefined ||
        this.isChapterOwner() ||
        treePath.contains(this.ctrl.path, path) || // can always go back
        this.ctrl.tree.lastMainlineNode(path).ply <= this.data.chapter.conceal;
  onJump = () => {
    if (this.gamebookPlay) this.gamebookPlay.onJump();
    else this.chapters.localPaths[this.vm.chapterId] = this.ctrl.path; // don't remember position on gamebook
  };
  onFlip = (flipped: boolean) => {
    if (this.chapters.newForm.isOpen()) return false;
    this.chapterFlipMapProp(this.data.chapter.id, flipped);
    return true;
  };

  isClockTicking = (path: TreePath) =>
    path !== '' && this.data.chapter.relayPath === path && !isFinished(this.data.chapter);

  isRelayAwayFromLive = (): boolean =>
    !!this.relay &&
    !isFinished(this.data.chapter) &&
    defined(this.data.chapter.relayPath) &&
    this.ctrl.path !== this.data.chapter.relayPath;

  isRelayAndInVariation = (): boolean =>
    this.isRelayAwayFromLive() && !treePath.contains(this.data.chapter.relayPath!, this.ctrl.path);

  setPath = (path: TreePath, node: TreeNode) => {
    this.invalidateSourceGameAnalysis();
    this.arrowHistory = [];
    this.onSetPath(path);
    this.commentForm.onSetPath(this.vm.chapterId, path, node);
  };
  private readonly invalidateSourceGameAnalysis = () => {
    if (
      !this.data.chapter.serverEval?.sourceGame ||
      matchesSourceGame(this.ctrl.tree.root, this.sourceGameLine)
    )
      return;
    clearSourceGameEvals(this.ctrl.tree.root);
    delete this.ctrl.data.analysis;
    delete this.ctrl.data.game.division;
    delete this.data.chapter.serverEval;
    this.sourceGameLine = [];
    this.localAnalysis.reset();
  };

  deleteNode = (path: TreePath) => {
    this.invalidateSourceGameAnalysis();
    return this.makeChange(
      'deleteNode',
      this.addChapterId({
        path,
        jumpTo: this.ctrl.path,
      }),
    );
  };
  promote = (path: TreePath, toMainline: boolean) => {
    this.invalidateSourceGameAnalysis();
    return this.makeChange(
      'promote',
      this.addChapterId({
        toMainline,
        path,
      }),
    );
  };
  forceVariation = (path: TreePath, force: boolean) =>
    this.makeChange(
      'forceVariation',
      this.addChapterId({
        force,
        path,
      }),
    );
  toggleSticky = () => {
    this.vm.mode.sticky = !this.vm.mode.sticky && this.data.features.sticky;
    this.xhrReload();
  };
  toggleWrite = () => {
    this.vm.mode.write = !this.vm.mode.write && this.members.canContribute();
    if (this.relay) this.relayRecProp(this.vm.mode.write);
    else this.nonRelayRecMapProp(this.data.id, this.vm.mode.write);
    this.xhrReload();
  };
  toggleStudyFormIfAllowed = () => {
    if (!this.members.isOwner()) return;
    this.form.open.toggle();
    this.redraw();
  };
  goToPrevChapter = () => {
    const chapter = this.prevChapter();
    if (chapter) this.setChapter(chapter.id);
  };
  goToNextChapter = () => {
    const chapter = this.nextChapter();
    if (chapter) this.setChapter(chapter.id);
  };
  setGamebookOverride = (o: GamebookOverride) => {
    this.vm.gamebookOverride = o;
    this.instantiateGamebookPlay();
    this.configureAnalysis();
    this.ctrl.userJump(this.ctrl.path);
    if (!o) this.xhrReload();
    else if (o === 'analyse') this.ctrl.startCeval();
  };
  explorerGame = (gameId: string, insert: boolean) =>
    this.makeChange('explorerGame', this.withPosition({ gameId, insert }));
  onPremoveSet = () => this.gamebookPlay?.onPremoveSet();
  baseUrl = () => {
    const current = location.href;
    const studyIdOffset = current.indexOf(`/${this.data.id}`);
    return studyIdOffset === -1 ? `/study/${this.data.id}` : current.slice(0, studyIdOffset + 9);
  };
  updateHistoryAndAddressBar = () => {
    if (this.ctrl.isEmbed) return;
    const studyUrl = this.baseUrl();
    const chapterUrl = `${studyUrl}/${this.vm.chapterId}`;
    if (this.relay) this.relay.updateAddressBar(studyUrl, chapterUrl);
    else if (chapterUrl !== location.href) history.replaceState({}, '', chapterUrl);
  };
  socketSendNodeData = () => {
    if (!this.isWriting()) return false;
    const data: { ch: string; sticky?: false } = { ch: this.vm.chapterId };
    if (!this.vm.mode.sticky) data.sticky = false;
    return data;
  };
  socketHandler = (t: string, d: any) => {
    const handler = (this.socketHandlers as any as SocketHandlers)[t];
    if (handler) {
      handler(d);
      return true;
    }
    return !!this.relay?.socketHandler(t, d);
  };
  embeddablePath = (path: string) => {
    if (!this.ctrl.isEmbed) return path;
    const p = `${path.startsWith('/embed/') ? '' : '/embed'}${path}`;
    if (!location.search) return p;
    const s = p.split('#');
    return `${s[0]}${location.search}${s[1] ? `#${s[1]}` : ''}`;
  };
  hideMoves = () => this.ctrl.actionMenu() && !this.relay && this.ctrl.isEmbed;

  socketHandlers: Handlers = {
    path: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (!this.vm.mode.sticky) {
        this.vm.behind++;
        return this.redraw();
      }
      if (position.chapterId !== this.data.position.chapterId || !this.ctrl.tree.pathExists(position.path))
        return this.xhrReload();
      this.data.position.path = position.path;
      if (who && who.s === site.sri) return;
      this.ctrl.userJump(position.path);
      this.redraw();
    },
    addNode: d => {
      const position = d.p,
        node = completeNode(d.n),
        who = d.w,
        sticky = d.s;
      if (d.relayPath === '!') d.relayPath = treePath.append(d.p.path, node.id);
      this.setMemberActive(who);
      this.chapters.addNode(d);
      this.multiCloudEval?.addNode(d);
      this.relay?.onAddNode();
      if (sticky && !this.vm.mode.sticky) this.vm.behind++;
      if (this.wrongChapter(d)) {
        if (sticky && !this.vm.mode.sticky) this.redraw();
        return;
      }
      this.data.chapter.relayPath = d.relayPath;
      const newPath = this.ctrl.tree.addNode(node, position.path);
      if (!newPath) return this.xhrReload();
      this.privateMoves.delete(this.ctrl.tree.nodeAtPath(newPath));
      if (d.relayPath && !this.ctrl.tree.pathIsMainline(d.relayPath))
        this.ctrl.tree.promoteAt(d.relayPath, true);
      this.invalidateSourceGameAnalysis();
      if (sticky) this.data.position.path = newPath;
      // Follow our own edit even off the main line with sync disabled. A late
      // acknowledgement must not move us back after navigating elsewhere.
      if (who?.s === site.sri) {
        if (position.path === this.ctrl.path) return this.ctrl.finishMove(newPath);
        return this.redraw();
      }
      if (
        (sticky && this.vm.mode.sticky) ||
        (position.path === this.ctrl.path &&
          (position.path === treePath.fromNodeList(this.ctrl.mainline) || d.relayPath === newPath))
      )
        this.ctrl.jump(newPath);
      return this.redraw();
    },
    deleteNode: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (this.wrongChapter(d)) return;
      // deleter already has it done
      if (who && who.s === site.sri) return;
      if (!this.ctrl.tree.pathExists(d.p.path)) return this.xhrReload();
      this.ctrl.tree.deleteNodeAt(position.path);
      this.invalidateSourceGameAnalysis();
      this.ctrl.jump(this.ctrl.tree.longestValidPath(this.ctrl.path));
      return this.redraw();
    },
    reorderSibling: d => {
      this.setMemberActive(d.w);
      if (this.wrongChapter(d)) return;
      if (!this.ctrl.tree.reorderSibling(d.p.path, d.target)) {
        this.xhrReload();
        return;
      }
      this.invalidateSourceGameAnalysis();
      this.ctrl.jump(this.ctrl.path);
      this.ctrl.setAutoShapes();
      this.redraw();
    },
    promote: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (this.wrongChapter(d) || (who && who.s === site.sri)) return;
      if (!this.ctrl.tree.pathExists(d.p.path)) return this.xhrReload();
      this.ctrl.tree.promoteAt(position.path, d.toMainline);
      this.invalidateSourceGameAnalysis();
      this.ctrl.jump(!this.vm.mode.sticky && this.relay ? d.p.path : this.ctrl.path);
      return this.redraw();
    },
    reload: d => {
      if (d?.reason === 'overweight') alert(i18n.site.studyChapterTooLarge);
      this.xhrReload();
    },
    changeChapter: d => {
      this.setMemberActive(d.w);
      this.data.position = d.p;
      if (this.vm.mode.sticky) {
        this.chapters.scroller.request('smooth'); // non-sticky scroll request is set in `setChapter`
        this.xhrReload();
      } else {
        this.vm.behind++;
        this.redraw();
      }
    },
    reloadStudy: d => {
      this.setMemberActive(d.w);
      this.xhrReload();
    },
    descChapter: d => {
      this.setMemberActive(d.w);
      if (d.w && d.w.s === site.sri) return;
      if (this.data.chapter.id === d.chapterId) {
        this.data.chapter.description = d.desc;
        this.chapterDesc.set(d.desc);
      }
      this.redraw();
    },
    descStudy: d => {
      this.setMemberActive(d.w);
      if (d.w && d.w.s === site.sri) return;
      this.data.description = d.desc;
      this.studyDesc.set(d.desc);
      this.redraw();
    },
    setTopics: d => {
      this.setMemberActive(d.w);
      this.data.topics = d.topics;
      this.redraw();
    },
    addChapter: d => {
      this.setMemberActive(d.w);
      if (d.s && !this.vm.mode.sticky) this.vm.behind++;
      if (d.s) this.data.position = d.p;
      const mine = d.w?.s === site.sri;
      if (mine) this.vm.mode.write = this.relay ? this.relayRecProp() : this.nonRelayRecMapProp(this.data.id);
      this.chapterReload.added(mine ? d.p.chapterId : undefined);
      this.xhrReload();
    },
    members: d => {
      this.members.update(d);
      this.configureAnalysis();
      this.redraw();
    },
    chapters: d => {
      const prevChapters = this.chapters.list.all();
      this.chapters.loadFromServer(d);
      if (!this.currentChapter()) {
        const prevIndex = prevChapters.findIndex(ch => ch.id === this.vm.chapterId);
        const newIndex = prevIndex === -1 ? 0 : prevIndex >= d.length ? d.length - 1 : prevIndex;
        this.vm.chapterId = d[newIndex].id;
        if (!this.vm.mode.sticky) this.xhrReload();
      }
      this.redraw();
    },
    shapes: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (d.p.chapterId !== this.vm.chapterId) return;
      if (who && who.s === site.sri) return this.redraw(); // update shape indicator in column move view
      if (this.ctrl.path === position.path) {
        this.arrowHistory.push(this.ctrl.node.shapes?.slice() ?? []);
        this.ctrl.withBoard(board => board.setMarks(studyMarks(d.s)));
      }
      this.ctrl.tree.setShapes(d.s, position.path);
      this.redraw();
    },
    validationError: d => {
      if (this.ctrl.justPlayed) this.ctrl.reset();
      alert(d.error);
    },
    setComment: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (!d.titleOnly || (d.c.by.kind === 'user' && d.c.by.id === this.ctrl.opts.userId))
        this.commentForm.acknowledge(position.chapterId, position.path, who.s);
      if (this.wrongChapter(d)) return;
      this.ctrl.tree.setCommentAt(d.c, position.path);
      this.redraw();
    },
    setTags: d => {
      this.setMemberActive(d.w);
      this.chapters.setTags(d.chapterId, d.tags);
      if (d.chapterId !== this.vm.chapterId) return;
      this.data.chapter.tags = d.tags;
      this.relay?.onNewTags(d.chapterId, d.tags);
      this.redraw();
    },
    deleteComment: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (this.wrongChapter(d)) return;
      this.ctrl.tree.deleteCommentAt(d.id, position.path);
      this.redraw();
    },
    glyphs: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (this.wrongChapter(d)) return;
      this.ctrl.tree.setGlyphsAt(d.g, position.path);
      if (this.ctrl.path === position.path) this.ctrl.setAutoShapes();
      this.redraw();
    },
    clock: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (d.relayClocks) this.relay?.setClockToChapterPreview(d, d.relayClocks);
      if (this.wrongChapter(d)) return;
      this.ctrl.tree.setClockAt(d.c, position.path);
      this.redraw();
    },
    forceVariation: d => {
      const position = d.p,
        who = d.w;
      this.setMemberActive(who);
      if (this.wrongChapter(d)) return;
      this.ctrl.tree.forceVariationAt(position.path, d.force);
      this.redraw();
    },
    conceal: d => {
      if (this.wrongChapter(d)) return;
      this.data.chapter.conceal = d.ply;
      this.redraw();
    },
    liking: d => {
      this.data.likes = d.l.likes;
      if (d.w && d.w.s === site.sri) this.data.liked = d.l.me;
      this.redraw();
    },
    error(msg: string) {
      alert(msg);
    },
    evalHitMulti: (e: EvalHitMulti | EvalHitMultiArray) => {
      ('multi' in e ? e.multi : [e]).forEach(ev => {
        this.multiBoard.multiCloudEval?.onCloudEval(ev);
      });
    },
  };
}
