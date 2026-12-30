import {
  coordinateMove,
  moveDestinations,
  type BoardEffect,
  type BoardMark,
  type BoardView,
} from '@lixiangqi/board';
import { outcomeBar } from '@lixiangqi/explorer';

import {
  boardInput,
  createXiangqiBoard,
  websiteBoardPresentation,
  xiangqiPosition,
  type BoardPreferences,
} from 'lib/board';
import menuHover from 'lib/menuHover';

import { continuesLine, showBranch, showOrders, type Guide, type Replay } from './trainerGuide';
import {
  badge,
  element,
  makeStarMark,
  meter,
  practiceSounds,
  statusRing,
  svgIcon,
  toggleSwitch,
  type Counter,
  type StudioBook,
  type StudioCandidate,
  type StudioData,
  type StudioFolder,
  type StudioSavedMove,
  type StudioTrailStep,
  type TrainerAction as Action,
} from './trainerPanel';

interface Config extends BoardPreferences {
  lobbyUrl: string;
  analysisUrl: string;
  loginUrl: string;
  retry: string;
  save: string;
  destination: boolean;
  error: string;
  board: string;
  explorerEndpoint: string;
}

interface Frame {
  from?: string;
  fen: string;
  move: string;
}

interface Board {
  fen: string;
  side: string;
  lastMove: string | null;
  arrow: string | null;
  hintSquare?: string | null;
  trail: string;
  opening?: string;
  legal: string[];
  frames: Frame[];
  steps?: StudioTrailStep[];
}

interface Screen {
  advance?: string;
  moveOutcome?: 'accepted' | 'retry' | 'incorrect';
  revision: number;
  screen: string;
  title: string;
  body: string;
  actions: Action[];
  info: string[];
  context: string;
  counters?: Counter[];
  recall?: { notation: string; name?: string; detail?: string };
  board?: Board;
  studio?: StudioData;
  guide?: Guide;
  replay?: Replay;
  hintHelp?: string;
}

type InspectorTab = 'build' | 'practice' | 'games';
type ModalKind =
  | { type: 'none' }
  | { type: 'settings' }
  | { type: 'starters' }
  | { type: 'deleteBook'; book: StudioBook }
  | { type: 'deleteFolder'; side: 'red' | 'black'; folder: StudioFolder };

type InlineEdit =
  | { kind: 'none' }
  | { kind: 'newFolder'; side: 'red' | 'black' }
  | { kind: 'newBook'; side: 'red' | 'black'; folder: string }
  | { kind: 'renameFolder'; side: 'red' | 'black'; oldName: string }
  | { kind: 'renameBook'; bookId: string; currentName: string }
  | { kind: 'renameStageBook'; bookId: string; currentName: string };

function guestKey(): string {
  const key = 'openingTrainer.guest';
  const stored = localStorage.getItem(key);
  if (stored && /^[a-f0-9]{64}$/.test(stored)) return stored;
  const token = Array.from(window.crypto.getRandomValues(new Uint8Array(32)), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  localStorage.setItem(key, token);
  return token;
}

const studioLabels = () => i18n.openingTrainer;

export function initModule(config: Config): void {
  const root = document.getElementById('opening-trainer')!;
  const pageHeading = root.querySelector('h1')!;
  const openingGuide = root.querySelector<HTMLDetailsElement>('#opening-trainer-guide')!;
  openingGuide.open = false;
  const signIn = () =>
    location.assign(config.loginUrl + '?referrer=' + encodeURIComponent(location.pathname));
  root.className = 'opening-trainer';

  // Persistent 3-column Studio shell
  const sidebar = element('aside', 'ot-sidebar');
  const sidebarContent = element('div', 'ot-sidebar__inner');
  const leftResizer = element('div', 'ot-resizer ot-resizer--left');
  leftResizer.setAttribute('role', 'separator');
  leftResizer.setAttribute('aria-orientation', 'vertical');
  leftResizer.title = studioLabels().resizeSidebar;
  sidebar.append(sidebarContent, leftResizer);

  const sidebarBackdrop = element('div', 'ot-sidebar-backdrop');
  const stageCol = element('section', 'ot-stage');
  const stageTop = element('header', 'ot-stage__top');
  const boardArea = element('div', 'ot-board-area');
  const stage = element('div', 'opening-trainer__stage');
  const frame = element('div', 'main-board xiangqi9x10');
  const surface = element('div', 'cg-wrap xiangqi9x10');
  surface.setAttribute('role', 'application');
  surface.setAttribute('aria-label', config.board);
  frame.append(surface);
  stage.append(frame);
  const practiceIntroOverlay = element('div', 'ot-practice-intro');
  practiceIntroOverlay.hidden = true;
  const analysisBoardHost = element('div', 'ot-analysis-board-host');
  analysisBoardHost.hidden = true;
  const analysisPanelHost = element('div', 'ot-analysis-panel-host');
  boardArea.append(stage, analysisBoardHost, practiceIntroOverlay);
  const stageBottom = element('footer', 'ot-stage__bottom');
  stageCol.append(stageTop, boardArea, stageBottom);

  const inspector = element('section', 'ot-inspector');
  const rightResizer = element('div', 'ot-resizer ot-resizer--right');
  rightResizer.setAttribute('role', 'separator');
  rightResizer.setAttribute('aria-orientation', 'vertical');
  rightResizer.title = studioLabels().resizePanel;
  const tabsBar = element('nav', 'ot-tabs');
  const inspectorBody = element('div', 'ot-inspector__body');
  const statusBox = element('div', 'ot-status');
  statusBox.setAttribute('role', 'status');
  const toastBox = element('div', 'ot-toast');
  toastBox.setAttribute('aria-live', 'polite');
  inspector.append(rightResizer, tabsBar, inspectorBody, statusBox);

  const initPanelResizer = (
    handle: HTMLElement,
    cssVar: string,
    storageKey: string,
    side: 'left' | 'right',
    minPx: number,
    maxPx: number,
  ) => {
    const saved = Number(localStorage.getItem(storageKey));
    if (Number.isFinite(saved) && saved >= minPx && saved <= maxPx) {
      root.style.setProperty(cssVar, `${saved}px`);
    }
    handle.ondblclick = () => {
      localStorage.removeItem(storageKey);
      root.style.removeProperty(cssVar);
    };
    handle.onpointerdown = e => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('is-dragging');
      root.classList.add('is-resizing');
      const startX = e.clientX;
      const startWidth = (side === 'left' ? sidebar : inspector).getBoundingClientRect().width;
      const onMove = (ev: PointerEvent) => {
        const delta = side === 'left' ? ev.clientX - startX : startX - ev.clientX;
        const maxAllowed = Math.min(maxPx, Math.floor(window.innerWidth * 0.42));
        const next = Math.round(Math.max(minPx, Math.min(maxAllowed, startWidth + delta)));
        root.style.setProperty(cssVar, `${next}px`);
      };
      const onUp = (ev: PointerEvent) => {
        handle.releasePointerCapture(ev.pointerId);
        handle.classList.remove('is-dragging');
        root.classList.remove('is-resizing');
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        const finalWidth = Math.round((side === 'left' ? sidebar : inspector).getBoundingClientRect().width);
        localStorage.setItem(storageKey, String(finalWidth));
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    };
  };
  initPanelResizer(leftResizer, '--ot-sidebar-w', 'openingTrainer.sidebarWidth', 'left', 220, 420);
  initPanelResizer(rightResizer, '--ot-inspector-w', 'openingTrainer.inspectorWidth', 'right', 300, 560);

  const floatingMenu = element('div', 'ot-floating-menu');
  let menuAnchor: HTMLElement | undefined;
  floatingMenu.hidden = true;

  const dialog = element('dialog', 'ot-modal');
  dialog.onclick = e => {
    if (e.target === dialog) closeModal();
  };

  root.replaceChildren(sidebarBackdrop, sidebar, stageCol, inspector, floatingMenu, toastBox, dialog);

  let screen: Screen | undefined;
  let ground: BoardView | undefined;
  let analysisActive = false;
  let analysisLoading = false;
  let analysisHandle: { destroy(): void } | undefined;
  let pending = false;
  let advanceTimer: number | undefined;
  let toastTimer: number | undefined;
  let practiceIntroVisible = false;

  // UI state
  let sidebarCollapsed = false;
  const drawerLayout = window.matchMedia('(max-width: 1080px)');
  const stackedLayout = window.matchMedia('(max-width: 760px)');
  const reviewMessage = element('div', 'ot-review-message');
  reviewMessage.setAttribute('role', 'status');
  let mobileDrawerOpen = false;
  let activeTab: InspectorTab = 'build';
  let wdlStatsOn = true;
  let boardFlipped = false;
  let lastSide: 'red' | 'black' = 'red';
  let hoveredMove: string | undefined;
  let rememberedTrail: StudioTrailStep[] = [];
  let inlineEdit: InlineEdit = { kind: 'none' };
  let modalState: ModalKind = { type: 'none' };
  let noteDraftBookId = '';
  let noteDraftFen = '';
  let noteDraftText = '';
  let draggedBookId: string | undefined;

  let gapOrigin: { path: string; move: string } | undefined;
  let expandMove: string | undefined;
  let replayTimer: number | undefined;
  let newLine = false;

  function openGap(move: string, moves: string) {
    gapOrigin = { path: screen!.guide!.here.moves, move };
    void send('setPath', moves);
  }

  function endReplay() {
    window.clearTimeout(replayTimer);
    replayTimer = undefined;
    if (screen?.board && screen.studio) {
      syncBoard(screen.board);
      renderStageChrome(screen.studio);
      renderInspector(screen.studio);
    }
  }

  function playLine() {
    const scr = screen;
    const board = scr?.board,
      replay = scr?.replay,
      st = scr?.studio;
    if (!board?.steps?.length || !replay || !st || !ground || !animationDuration() || practiceIntroVisible)
      return;
    const steps = board.steps;
    let i = 0;
    ground.setInteraction({ mode: 'display' });
    ground.setMarks([], 'annotation');
    ground.display(xiangqiPosition(replay.root), { kind: 'jump' });
    const advance = () => {
      if (screen !== scr || !ground) return;
      if (i === steps.length || !animationDuration()) return endReplay();
      const step = steps[i++];
      ground.display(xiangqiPosition(step.fen, step.move), { kind: 'forward' });
      stageBottom.querySelectorAll('.ot-chip').forEach((chip, index) => {
        chip.classList.toggle('is-active', index === i);
        if (index === i) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
      replayTimer = window.setTimeout(advance, Math.max(animationDuration(), 320));
    };
    replayTimer = window.setTimeout(advance, 320);
    renderStageChrome(st);
    renderInspector(st);
  }

  const animationDuration = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : (config.animationDuration ?? 280);

  // Keep the current instructions beside the board without scrolling the page
  // or rebuilding the controls when a player rotates their phone.
  function placeReviewMessage(head: Element) {
    if (!stackedLayout.matches) head.after(reviewMessage);
    else if (reviewMessage.parentElement !== stageCol) stageBottom.before(reviewMessage);
  }

  stackedLayout.addEventListener('change', () => {
    const head = inspectorBody.querySelector('.ot-practice-panel__head');
    if (head && reviewMessage.isConnected) placeReviewMessage(head);
  });

  drawerLayout.addEventListener('change', () => {
    closeFloatingMenu();
    mobileDrawerOpen = false;
    syncLayoutClasses();
  });

  sidebarBackdrop.onclick = () => {
    mobileDrawerOpen = false;
    syncLayoutClasses();
  };

  document.addEventListener('pointerdown', e => {
    if (!floatingMenu.hidden && !floatingMenu.contains(e.target as Node)) {
      closeFloatingMenu(false);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !dialog.open) {
      if (!floatingMenu.hidden) closeFloatingMenu();
      else if (inlineEdit.kind !== 'none') {
        inlineEdit = { kind: 'none' };
        renderStudio();
      } else if (mobileDrawerOpen) {
        mobileDrawerOpen = false;
        syncLayoutClasses();
      } else if (analysisActive) {
        exitAnalysisMode(true);
      }
    }
  });

  function showToast(text: string) {
    window.clearTimeout(toastTimer);
    toastBox.textContent = text;
    toastBox.classList.add('is-visible');
    toastTimer = window.setTimeout(() => {
      toastBox.classList.remove('is-visible');
    }, 2800);
  }

  document.addEventListener('focusin', e => {
    if (menuAnchor && !floatingMenu.contains(e.target as Node)) closeFloatingMenu(false);
  });

  function closeFloatingMenu(restoreFocus = true) {
    const anchor = menuAnchor;
    menuAnchor = undefined;
    anchor?.setAttribute('aria-expanded', 'false');
    floatingMenu.hidden = true;
    floatingMenu.replaceChildren();
    if (restoreFocus) anchor?.focus({ preventScroll: true });
  }

  function openFloatingMenu(anchor: HTMLElement, buildItems: (menu: HTMLElement) => void) {
    closeFloatingMenu();
    buildItems(floatingMenu);
    menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    floatingMenu.hidden = false;
    const rect = anchor.getBoundingClientRect();
    const menuRect = floatingMenu.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.right - menuRect.width, window.innerWidth - menuRect.width - 8));
    const top =
      rect.bottom + menuRect.height + 8 <= window.innerHeight
        ? rect.bottom + 6
        : Math.max(8, rect.top - menuRect.height - 6);
    floatingMenu.style.left = `${left}px`;
    floatingMenu.style.top = `${top}px`;
    floatingMenu.querySelector('button')?.focus({ preventScroll: true });
  }

  function openModal(next: ModalKind) {
    modalState = next;
    renderModal();
    if (next.type !== 'none' && !dialog.open) dialog.showModal();
  }

  function closeModal() {
    modalState = { type: 'none' };
    if (dialog.open) dialog.close();
    dialog.replaceChildren();
  }

  function syncLayoutClasses() {
    const wasOpen = root.classList.contains('is-drawer-open');
    root.classList.toggle('is-sidebar-collapsed', !drawerLayout.matches && sidebarCollapsed);
    root.classList.toggle('is-drawer-open', mobileDrawerOpen);
    stageCol.inert = inspector.inert = mobileDrawerOpen;
    if (wasOpen !== mobileDrawerOpen) {
      const toggle = mobileDrawerOpen ? '.ot-sidebar [data-action="toggleSidebar"]' : '.ot-reopen-btn';
      root.querySelector<HTMLButtonElement>(toggle)?.focus({ preventScroll: true });
    }
    if (analysisActive || screen?.screen !== 'review') reviewMessage.remove();
    root.classList.toggle('is-analysis-active', analysisActive);
    stage.hidden = analysisActive;
    analysisBoardHost.hidden = !analysisActive;
    inspectorBody.classList.toggle('is-analysis-panel', analysisActive);
  }

  async function enterAnalysisMode() {
    const st = screen?.studio;
    const b = screen?.board;
    if (!st || !b || analysisLoading) return;
    if (analysisActive) {
      exitAnalysisMode(true);
      return;
    }
    if (replayTimer !== undefined) endReplay();
    hidePracticeIntro();
    analysisLoading = true;
    analysisActive = true;
    syncLayoutClasses();
    renderStageChrome(st);
    analysisPanelHost.replaceChildren(element('div', 'ot-analysis-loading', studioLabels().loadingAnalysis));
    inspectorBody.replaceChildren(analysisPanelHost);

    const isStudio = st.mode === 'studio';
    const initialFen = isStudio ? undefined : b.fen;
    const trailMoves = isStudio ? st.trail.map(t => t.move) : [];
    const sampleLabels = [
      ...st.trail.map(t => t.notation),
      ...st.savedAtPosition.map(m => m.notation),
      ...st.candidates.map(c => c.notation),
    ].join('');
    const notationStyle = /[\u4e00-\u9fff]/.test(sampleLabels) ? 'chinese' : undefined;

    try {
      await site.asset.loadCssPath('analyse.trainerScratchpad');
      const handle = await site.asset.loadEsm<{ destroy(): void }>('analyse.trainerScratchpad', {
        init: {
          boardContainer: analysisBoardHost,
          panelContainer: analysisPanelHost,
          rootElement: root,
          initialFen,
          trailMoves,
          orientation: effectiveOrientation(b.side),
          explorerEndpoint: config.explorerEndpoint,
          pref: {
            destination: config.destination,
            highlight: config.highlight ?? true,
            animationDuration: config.animationDuration ?? 280,
            moveEvent: config.moveEvent ?? 2,
            notationStyle,
          },
          onExit: () => exitAnalysisMode(true),
        },
      });
      if (!analysisActive) {
        handle.destroy();
        return;
      }
      analysisHandle = handle;
    } catch {
      analysisActive = false;
      syncLayoutClasses();
      showToast(config.error);
      if (screen?.board) syncBoard(screen.board);
      renderStudio();
    } finally {
      analysisLoading = false;
    }
  }

  function exitAnalysisMode(restoreBoard = true) {
    if (!analysisActive && !analysisHandle) return;
    analysisActive = false;
    analysisHandle?.destroy();
    analysisHandle = undefined;
    analysisBoardHost.replaceChildren();
    analysisPanelHost.replaceChildren();
    syncLayoutClasses();
    if (restoreBoard) {
      if (screen?.board) syncBoard(screen.board);
      renderStudio();
    }
  }

  function effectiveOrientation(baseSide: string): 'red' | 'black' {
    const normalized = baseSide === 'black' ? 'black' : 'red';
    if (!boardFlipped) return normalized;
    return normalized === 'red' ? 'black' : 'red';
  }

  function currentArrow(b: Board, st?: StudioData): string | null {
    if (st?.mode === 'practice' || st?.mode === 'model') return b.arrow;
    if (hoveredMove) return hoveredMove;
    if (st && st.savedAtPosition.length > 0 && st.position.ownTurn) {
      const firstActive = st.savedAtPosition.find(m => !m.paused) ?? st.savedAtPosition[0];
      return firstActive.move;
    }
    return b.arrow;
  }

  function applyBoardMarks(arrowMove: string | null, hintSquare?: string | null, showStar = false) {
    if (!ground) return;
    const draw = () => {
      if (!ground || surface.clientWidth === 0) return;
      const coords = arrowMove ? coordinateMove(arrowMove) : undefined;
      if (coords?.[0] && coords[1]) {
        const marks: BoardMark[] = [{ from: coords[0], to: coords[1], brush: 'green' }];
        if (showStar) marks.push(makeStarMark(coords[1]));
        ground.setMarks(marks, 'annotation');
      } else if (hintSquare) {
        ground.setMarks([{ from: hintSquare, brush: 'green' }], 'annotation');
      } else {
        ground.setMarks([], 'annotation');
      }
    };
    if (surface.clientWidth === 0) window.requestAnimationFrame(draw);
    else draw();
  }

  function showPracticeIntro(st: StudioData, scr: Screen) {
    practiceIntroVisible = true;
    const dueCount = scr.counters?.find(c => c.icon === 'due')?.value ?? st.dueInBook;
    const card = element('div', 'ot-practice-intro__card');
    const emblem = element('span', 'ot-general ot-practice-intro__emblem');
    emblem.dataset.side = scr.board?.side ?? st.activeSide;
    emblem.setAttribute('aria-hidden', 'true');
    const heading = element('h3', '', scr.context);
    const subtitle = element(
      'p',
      '',
      dueCount > 0 ? studioLabels().remainingCount(dueCount) : scr.body || st.i18n.practice,
    );
    const startBtn = element('button', 'ot-action-btn is-primary ot-practice-intro__btn');
    startBtn.type = 'button';
    startBtn.append(svgIcon('play', 'ot-icon'), element('span', '', st.i18n.practice));
    const dismiss = () => {
      practiceIntroVisible = false;
      practiceIntroOverlay.hidden = true;
      practiceIntroOverlay.replaceChildren();
      if (screen?.board) syncBoard(screen.board);
      if (screen?.studio) renderStageChrome(screen.studio);
      if (newLine && screen?.replay?.auto) playLine();
    };
    startBtn.onclick = dismiss;
    practiceIntroOverlay.onclick = e => {
      if (e.target === practiceIntroOverlay) dismiss();
    };
    card.append(emblem, heading, subtitle, startBtn);
    practiceIntroOverlay.replaceChildren(card);
    practiceIntroOverlay.hidden = false;
    window.setTimeout(() => startBtn.focus(), 0);
  }

  function hidePracticeIntro() {
    if (!practiceIntroVisible) return;
    practiceIntroVisible = false;
    practiceIntroOverlay.hidden = true;
    practiceIntroOverlay.replaceChildren();
  }

  function moveEffects(fromFen: string | undefined, uci: string | null | undefined): BoardEffect[] {
    if (!fromFen || !uci) return [];
    const dest = coordinateMove(uci)[1];
    return dest && xiangqiPosition(fromFen).pieces.has(dest) ? ['capture'] : [];
  }

  function applyLocalMove(fromFen: string, uci: string) {
    const pos = xiangqiPosition(fromFen);
    const coords = coordinateMove(uci);
    if (!coords?.[0] || !coords[1]) return pos;
    const [from, to] = coords;
    const pieces = new Map(pos.pieces);
    const moving = pieces.get(from);
    if (!moving) return pos;
    pieces.delete(from);
    pieces.set(to, moving);
    return {
      ...pos,
      pieces,
      active: pos.active === 'red' ? 'black' : 'red',
      lastMove: [from, to] as const,
    };
  }

  function syncBoard(b: Board, forward = false, effects?: BoardEffect[]) {
    const st = screen?.studio;
    const pos = xiangqiPosition(b.fen, b.lastMove ?? undefined);
    const orientation = effectiveOrientation(b.side);
    const appearance = websiteBoardPresentation(config, 'practice', orientation);
    const firstMount = !ground;
    if (!ground) ground = createXiangqiBoard(surface, pos, appearance);
    else ground.setPresentation(appearance);
    ground.display(pos, { kind: forward ? 'forward' : 'jump', ...(effects ? { effects } : {}) });
    const arrowMove = currentArrow(b, st);
    const hintSquare = st?.mode === 'practice' ? b.hintSquare : undefined;
    const showStar = st?.mode === 'practice' && !!arrowMove;
    if (firstMount) window.requestAnimationFrame(() => applyBoardMarks(arrowMove, hintSquare, showStar));
    else applyBoardMarks(arrowMove, hintSquare, showStar);
    const legalMoves = practiceIntroVisible ? [] : st?.mode === 'studio' ? st.studioLegal : b.legal;
    const moveAction = st?.mode === 'studio' ? 'studioPlay' : 'move';
    ground.setInteraction(
      legalMoves.length
        ? {
            mode: 'play',
            participant: pos.active,
            destinations: moveDestinations(legalMoves),
            input: boardInput(config),
            showDestinations: config.destination,
            onMove: ({ from, to }) => void send(moveAction, from + to),
          }
        : { mode: 'display' },
    );
  }

  function updateHoverArrow(uci?: string) {
    if (hoveredMove === uci) return;
    hoveredMove = uci;
    const b = screen?.board;
    if (!b || !ground || pending) return;
    applyBoardMarks(currentArrow(b, screen?.studio));
  }

  function attachHoverPreview(node: HTMLElement, uci: string) {
    node.onpointerenter = e => {
      if (e.pointerType !== 'mouse') return;
      updateHoverArrow(uci);
    };
    node.onpointerleave = () => {
      if (hoveredMove === uci) updateHoverArrow(undefined);
    };
  }

  function menuButton(
    label: string,
    icon: Parameters<typeof svgIcon>[0] | null,
    onClick: () => void,
    danger = false,
  ) {
    const btn = element('button', 'ot-menu-item' + (danger ? ' is-danger' : ''));
    btn.type = 'button';
    if (icon) btn.append(svgIcon(icon, 'ot-icon'));
    btn.append(element('span', '', label));
    btn.onclick = e => {
      e.stopPropagation();
      closeFloatingMenu();
      onClick();
    };
    return btn;
  }

  function renderSidebar(st: StudioData) {
    const { i18n, daily, activeSide } = st;
    const sideData = st.sides[activeSide];

    // 1. Header
    const top = element('div', 'ot-sidebar__top');
    const brand = element('h2', 'ot-brand', i18n.title);
    const topActions = element('div', 'ot-icon-actions');

    const settingsBtn = element('button', 'ot-icon-btn');
    settingsBtn.type = 'button';
    settingsBtn.title = i18n.settings;
    settingsBtn.setAttribute('aria-label', i18n.settings);
    settingsBtn.dataset.action = 'openSettings';
    settingsBtn.append(svgIcon('gear'));
    settingsBtn.onclick = () => openModal({ type: 'settings' });

    const collapseBtn = element('button', 'ot-icon-btn');
    collapseBtn.type = 'button';
    collapseBtn.title = i18n.toggleSidebar;
    collapseBtn.setAttribute('aria-label', i18n.toggleSidebar);
    collapseBtn.dataset.action = 'toggleSidebar';
    collapseBtn.append(svgIcon('sidebar'));
    collapseBtn.onclick = () => {
      if (drawerLayout.matches) {
        mobileDrawerOpen = false;
      } else {
        sidebarCollapsed = !sidebarCollapsed;
      }
      syncLayoutClasses();
    };

    topActions.append(settingsBtn, collapseBtn);
    top.append(brand, topActions);

    // 2. Daily Practice Hero Card
    const dailyCard = element('div', 'ot-daily-card');
    const dailyHead = element('div', 'ot-daily-card__head');
    const dailyTitles = element('div', 'ot-daily-card__titles');
    dailyTitles.append(
      element('strong', 'ot-daily-title', i18n.dailyPractice),
      element('span', 'ot-daily-sub', daily.goalProgressText),
    );
    const streakPill = element('span', 'ot-streak-pill');
    streakPill.dataset.tone = 'streak';
    streakPill.append(svgIcon('flame', 'ot-icon ot-icon--flame'), element('span', '', daily.streakShort));
    dailyHead.append(dailyTitles, streakPill);

    const splitCta = element('div', 'ot-practice-split');
    const mainCta = element('button', 'ot-practice-main');
    mainCta.type = 'button';
    mainCta.dataset.action = 'practiceDue';
    mainCta.disabled = daily.totalGlobal === 0;
    mainCta.append(svgIcon('play', 'ot-icon ot-icon--play'), element('span', '', daily.ctaText));
    mainCta.onclick = () => {
      const mode = daily.recommendedGlobal > 0 ? 'daily' : daily.dueGlobal > 0 ? 'due' : 'early';
      mobileDrawerOpen = false;
      syncLayoutClasses();
      void send('studioPractice', `global\n${mode}`);
    };

    const caretBtn = element('button', 'ot-practice-caret');
    caretBtn.type = 'button';
    caretBtn.disabled = daily.totalGlobal === 0;
    caretBtn.setAttribute('aria-label', i18n.practice);
    caretBtn.append(svgIcon('chevronDown'));
    caretBtn.onclick = e => {
      e.stopPropagation();
      openFloatingMenu(caretBtn, menu => {
        const queues: [string, string, number][] = [
          [i18n.daily, 'daily', daily.recommendedGlobal],
          [i18n.due, 'due', daily.dueGlobal],
          [i18n.weak, 'weak', daily.weakGlobal],
          [i18n.early, 'early', daily.earlyGlobal],
          [i18n.all, 'all', daily.totalGlobal],
        ];
        for (const [qLabel, qMode, count] of queues) {
          if (count <= 0 && qMode !== 'all') continue;
          const item = menuButton(`${qLabel} (${count})`, 'play', () => {
            mobileDrawerOpen = false;
            syncLayoutClasses();
            void send('studioPractice', `global\n${qMode}`);
          });
          menu.append(item);
        }
      });
    };
    splitCta.append(mainCta, caretBtn);
    dailyCard.append(dailyHead, splitCta);

    // 3. Red / Black Side Switcher
    const sideTabs = element('div', 'ot-side-tabs');
    for (const s of ['red', 'black'] as const) {
      const sInfo = st.sides[s];
      const tab = element('button', 'ot-side-tab' + (activeSide === s ? ' is-active' : ''));
      tab.type = 'button';
      tab.dataset.side = s;
      tab.dataset.action = 'selectSide';
      tab.dataset.value = s;
      tab.setAttribute('aria-pressed', String(activeSide === s));
      const piece = element('span', 'ot-general');
      piece.dataset.side = s;
      piece.setAttribute('aria-hidden', 'true');
      tab.append(piece, element('span', '', sInfo.tabLabel));
      tab.onclick = () => {
        inlineEdit = { kind: 'none' };
        void send('selectSide', s);
      };
      sideTabs.append(tab);
    }

    // 4. Repertoires Tree Header
    const treeHeader = element('div', 'ot-tree-header');
    treeHeader.append(element('span', 'ot-section-kicker', i18n.repertoires));
    const treeTools = element('div', 'ot-tree-tools');

    const newFolderBtn = element('button', 'ot-icon-btn ot-icon-btn--sm');
    newFolderBtn.type = 'button';
    newFolderBtn.title = i18n.addFolder;
    newFolderBtn.setAttribute('aria-label', i18n.addFolder);
    newFolderBtn.dataset.action = 'newFolder';
    newFolderBtn.append(svgIcon('folderPlus'));
    newFolderBtn.onclick = () => {
      inlineEdit = { kind: 'newFolder', side: activeSide };
      renderSidebar(st);
      sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.focus();
    };

    const newBookBtn = element('button', 'ot-new-btn');
    newBookBtn.type = 'button';
    newBookBtn.dataset.action = 'newBook';
    newBookBtn.append(svgIcon('filePlus', 'ot-icon'), element('span', '', i18n.newShort));
    newBookBtn.onclick = () => {
      inlineEdit = { kind: 'newBook', side: activeSide, folder: '' };
      renderSidebar(st);
      sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.focus();
    };

    treeTools.append(newFolderBtn, newBookBtn);
    treeHeader.append(treeTools);

    // 5. Repertoires & Folders Tree (No synthetic "My openings" folder!)
    const tree = element('div', 'ot-tree');
    tree.ondragover = e => {
      if (!draggedBookId) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.ot-folder-group')) {
        tree.classList.remove('is-root-drop-target');
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      tree.classList.add('is-root-drop-target');
    };
    tree.ondragleave = e => {
      if (!tree.contains(e.relatedTarget as Node | null)) {
        tree.classList.remove('is-root-drop-target');
      }
    };
    tree.ondrop = e => {
      tree.classList.remove('is-root-drop-target');
      if (!draggedBookId) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.ot-folder-group')) return;
      e.preventDefault();
      const bookId = draggedBookId;
      draggedBookId = undefined;
      const book = sideData.books.find(b => b.id === bookId);
      if (book && book.folder !== '') {
        void send('studioMoveBook', `${bookId}\n`);
      }
    };

    if (inlineEdit.kind === 'newFolder' && inlineEdit.side === activeSide) {
      tree.append(
        buildInlineInputRow('folder', '', i18n.newFolder, val => {
          inlineEdit = { kind: 'none' };
          if (val) void send('studioCreateFolder', `${activeSide}\n${val}`);
          else renderSidebar(st);
        }),
      );
    } else if (inlineEdit.kind === 'newBook' && inlineEdit.side === activeSide && inlineEdit.folder === '') {
      tree.append(
        buildInlineInputRow(
          'doc',
          '',
          i18n.name,
          val => {
            inlineEdit = { kind: 'none' };
            void send('studioCreateBook', `${activeSide}\n\n${val}`);
          },
          true,
        ),
      );
    }

    const rootBooks = sideData.books.filter(b => b.folder === '');
    for (const b of rootBooks) {
      tree.append(renderBookRow(st, b, false));
    }

    for (const folder of sideData.folders) {
      const folderGroup = element('div', 'ot-folder-group');
      folderGroup.ondragover = e => {
        if (!draggedBookId) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        folderGroup.classList.add('is-drop-target');
      };
      folderGroup.ondragleave = e => {
        if (!folderGroup.contains(e.relatedTarget as Node | null)) {
          folderGroup.classList.remove('is-drop-target');
        }
      };
      folderGroup.ondrop = e => {
        folderGroup.classList.remove('is-drop-target');
        if (!draggedBookId) return;
        e.preventDefault();
        e.stopPropagation();
        const bookId = draggedBookId;
        draggedBookId = undefined;
        const book = sideData.books.find(b => b.id === bookId);
        if (book && book.folder !== folder.name) {
          void send('studioMoveBook', `${bookId}\n${folder.name}`);
        }
      };
      if (
        inlineEdit.kind === 'renameFolder' &&
        inlineEdit.side === activeSide &&
        inlineEdit.oldName === folder.name
      ) {
        folderGroup.append(
          buildInlineInputRow('folder', folder.name, i18n.newFolder, val => {
            const old = folder.name;
            inlineEdit = { kind: 'none' };
            if (val && val !== old) void send('studioRenameFolder', `${activeSide}\n${old}\n${val}`);
            else renderSidebar(st);
          }),
        );
      } else {
        const fRow = element('div', 'ot-folder-row');
        const toggleBtn = element('button', 'ot-folder-toggle');
        toggleBtn.type = 'button';
        toggleBtn.dataset.action = 'studioToggleFolder';
        toggleBtn.dataset.value = folder.id;
        toggleBtn.setAttribute('aria-expanded', String(folder.expanded));
        toggleBtn.append(
          svgIcon(folder.expanded ? 'chevronDown' : 'chevronRight', 'ot-icon ot-chevron'),
          svgIcon('folder', 'ot-icon ot-folder-icon'),
          element('span', 'ot-tree-label', folder.name),
        );
        toggleBtn.onclick = () => void send('studioToggleFolder', folder.id);
        toggleBtn.ondblclick = e => {
          e.stopPropagation();
          inlineEdit = { kind: 'renameFolder', side: activeSide, oldName: folder.name };
          renderSidebar(st);
          sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.select();
        };

        const addInFolder = element('button', 'ot-row-action');
        addInFolder.type = 'button';
        addInFolder.title = i18n.addBook;
        addInFolder.setAttribute('aria-label', i18n.addBook);
        addInFolder.append(svgIcon('plus', 'ot-icon'));
        addInFolder.onclick = e => {
          e.stopPropagation();
          inlineEdit = { kind: 'newBook', side: activeSide, folder: folder.name };
          renderSidebar(st);
          sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.focus();
        };

        const moreBtn = element('button', 'ot-row-action');
        moreBtn.type = 'button';
        moreBtn.setAttribute('aria-label', folder.name);
        moreBtn.append(svgIcon('dots', 'ot-icon'));
        moreBtn.onclick = e => {
          e.stopPropagation();
          openFloatingMenu(moreBtn, menu => {
            menu.append(
              menuButton(i18n.addBook, 'plus', () => {
                inlineEdit = { kind: 'newBook', side: activeSide, folder: folder.name };
                renderSidebar(st);
                sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.focus();
              }),
              menuButton(i18n.renameFolder, 'pencil', () => {
                inlineEdit = { kind: 'renameFolder', side: activeSide, oldName: folder.name };
                renderSidebar(st);
                sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.select();
              }),
              menuButton(i18n.practiceFolder, 'play', () => {
                mobileDrawerOpen = false;
                syncLayoutClasses();
                void send('studioPractice', `folder:${activeSide}:${folder.name}\nall`);
              }),
              menuButton(
                i18n.deleteFolder,
                'trash',
                () => openModal({ type: 'deleteFolder', side: activeSide, folder }),
                true,
              ),
            );
          });
        };

        fRow.append(toggleBtn, addInFolder, moreBtn);
        folderGroup.append(fRow);
      }

      if (folder.expanded || (inlineEdit.kind === 'newBook' && inlineEdit.folder === folder.name)) {
        const childrenWrap = element('div', 'ot-folder-children');
        if (
          inlineEdit.kind === 'newBook' &&
          inlineEdit.side === activeSide &&
          inlineEdit.folder === folder.name
        ) {
          childrenWrap.append(
            buildInlineInputRow(
              'doc',
              '',
              i18n.name,
              val => {
                inlineEdit = { kind: 'none' };
                void send('studioCreateBook', `${activeSide}\n${folder.name}\n${val}`);
              },
              true,
            ),
          );
        }
        for (const b of sideData.books.filter(item => item.folder === folder.name)) {
          childrenWrap.append(renderBookRow(st, b, true));
        }
        folderGroup.append(childrenWrap);
      }
      tree.append(folderGroup);
    }

    // 6. Sidebar Footer
    const footer = element('div', 'ot-sidebar__footer');
    const startersBtn = element('button', 'ot-footer-link');
    startersBtn.type = 'button';
    startersBtn.dataset.action = 'openStarters';
    startersBtn.append(svgIcon('sparkles', 'ot-icon'), element('span', '', i18n.starterTemplates));
    startersBtn.onclick = () => openModal({ type: 'starters' });

    const deviationsBtn = element('button', 'ot-footer-link');
    deviationsBtn.type = 'button';
    deviationsBtn.dataset.action = 'openDeviations';
    deviationsBtn.append(
      svgIcon('branch', 'ot-icon'),
      element('span', '', st.games.signedIn ? st.games.deviationsLabel : i18n.sync),
    );
    deviationsBtn.onclick = () => {
      if (!st.games.signedIn) {
        signIn();
        return;
      }
      activeTab = 'games';
      mobileDrawerOpen = false;
      syncLayoutClasses();
      if (st.mode !== 'studio') void send('exitPractice');
      else renderInspector(st);
    };

    footer.append(startersBtn, deviationsBtn);
    sidebarContent.replaceChildren(top, dailyCard, sideTabs, treeHeader, tree, footer);
  }

  function buildInlineInputRow(
    icon: 'folder' | 'doc',
    initial: string,
    placeholder: string,
    onDone: (value: string) => void,
    allowEmpty = false,
  ): HTMLElement {
    const form = element('form', 'ot-inline-form');
    const input = element('input', 'ot-inline-input');
    input.type = 'text';
    input.maxLength = 80;
    input.value = initial;
    input.placeholder = placeholder;
    let finished = false;
    const commit = (val: string) => {
      if (finished) return;
      finished = true;
      onDone(val.trim());
    };
    form.onsubmit = e => {
      e.preventDefault();
      const trimmed = input.value.trim();
      if (!allowEmpty && !trimmed) {
        inlineEdit = { kind: 'none' };
        renderStudio();
        return;
      }
      commit(trimmed);
    };
    input.onkeydown = e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finished = true;
        inlineEdit = { kind: 'none' };
        renderStudio();
      }
    };
    input.onblur = () => {
      if (finished) return;
      const trimmed = input.value.trim();
      if (trimmed && trimmed !== initial) commit(trimmed);
      else {
        finished = true;
        inlineEdit = { kind: 'none' };
        renderStudio();
      }
    };
    form.append(svgIcon(icon, 'ot-icon'), input);
    return form;
  }

  function renderBookRow(st: StudioData, b: StudioBook, indented: boolean): HTMLElement {
    const { i18n } = st;
    if (inlineEdit.kind === 'renameBook' && inlineEdit.bookId === b.id) {
      return buildInlineInputRow('doc', b.name, i18n.name, val => {
        inlineEdit = { kind: 'none' };
        if (val && val !== b.name) void send('studioRenameBook', `${b.id}\n${val}`);
        else renderSidebar(st);
      });
    }
    const isActive = b.id === st.activeBookId;
    const row = element(
      'div',
      'ot-book-row' + (isActive ? ' is-active' : '') + (indented ? ' is-indented' : ''),
    );
    row.draggable = true;
    row.ondragstart = e => {
      draggedBookId = b.id;
      row.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', b.id);
      }
    };
    row.ondragend = () => {
      draggedBookId = undefined;
      row.classList.remove('is-dragging');
      sidebar
        .querySelectorAll('.is-drop-target, .is-root-drop-target')
        .forEach(el => el.classList.remove('is-drop-target', 'is-root-drop-target'));
    };

    const selectBtn = element('button', 'ot-book-select');
    selectBtn.type = 'button';
    selectBtn.dataset.action = 'selectBook';
    selectBtn.dataset.value = b.id;
    selectBtn.setAttribute('aria-label', `${b.name} ${b.detail}`);
    selectBtn.append(svgIcon('doc', 'ot-icon ot-doc-icon'), element('span', 'ot-tree-label', b.name));
    selectBtn.onclick = () => {
      activeTab = 'build';
      mobileDrawerOpen = false;
      syncLayoutClasses();
      void send('selectBook', b.id);
    };
    selectBtn.ondblclick = e => {
      e.stopPropagation();
      inlineEdit = { kind: 'renameBook', bookId: b.id, currentName: b.name };
      renderSidebar(st);
      sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.select();
    };

    const metaWrap = element('div', 'ot-book-meta');
    metaWrap.append(statusRing(b.percent, b.tone, b.prepared));
    if (b.due > 0) {
      const duePill = element('span', 'ot-due-pill', b.dueText);
      metaWrap.append(duePill);
    }

    const moreBtn = element('button', 'ot-row-action');
    moreBtn.type = 'button';
    moreBtn.setAttribute('aria-label', b.name);
    moreBtn.append(svgIcon('dots', 'ot-icon'));
    moreBtn.onclick = e => {
      e.stopPropagation();
      const sideFolders = st.sides[b.side].folders;
      openFloatingMenu(moreBtn, menu => {
        menu.append(
          menuButton(i18n.renameAction, 'pencil', () => {
            inlineEdit = { kind: 'renameBook', bookId: b.id, currentName: b.name };
            renderSidebar(st);
            sidebar.querySelector<HTMLInputElement>('.ot-inline-input')?.select();
          }),
          menuButton(i18n.practice, 'play', () => {
            mobileDrawerOpen = false;
            syncLayoutClasses();
            void send('studioPractice', `${b.id}\nall`);
          }),
          menuButton(i18n.autofill, 'sparkles', () => {
            if (b.id !== st.activeBookId) {
              void send('selectBook', b.id).then(() => send('studioAutofill', 'book'));
            } else {
              void send('studioAutofill', 'book');
            }
          }),
        );
        if (sideFolders.length > 0 || b.folder !== '') {
          const divider = element('div', 'ot-menu-divider', i18n.moveToFolder);
          menu.append(divider);
          const rootOption = menuButton(
            (b.folder === '' ? '✓ ' : '') + i18n.noFolderRoot,
            'doc',
            () => void send('studioMoveBook', `${b.id}\n`),
          );
          menu.append(rootOption);
          for (const f of sideFolders) {
            menu.append(
              menuButton(
                (b.folder === f.name ? '✓ ' : '') + f.name,
                'folder',
                () => void send('studioMoveBook', `${b.id}\n${f.name}`),
              ),
            );
          }
        }
        menu.append(
          menuButton(i18n.deleteRepertoire, 'trash', () => openModal({ type: 'deleteBook', book: b }), true),
        );
      });
    };

    row.append(selectBtn, metaWrap, moreBtn);
    return row;
  }

  function renderStageChrome(st: StudioData) {
    const { i18n } = st;

    // Top Context & Metrics Bar
    const leftGroup = element('div', 'ot-stage__title-area');
    const reopenBtn = element('button', 'ot-icon-btn ot-reopen-btn');
    reopenBtn.type = 'button';
    reopenBtn.title = i18n.toggleSidebar;
    reopenBtn.setAttribute('aria-label', i18n.toggleSidebar);
    reopenBtn.append(svgIcon('sidebar'));
    reopenBtn.onclick = () => {
      if (drawerLayout.matches) mobileDrawerOpen = !mobileDrawerOpen;
      else sidebarCollapsed = false;
      syncLayoutClasses();
    };
    leftGroup.append(reopenBtn);

    const titleStack = element('div', 'ot-title-stack');
    const practice = st.mode === 'practice';
    const side =
      practice && screen?.board ? (screen.board.side === 'black' ? 'black' : 'red') : st.activeSide;
    const crumbParts = [st.sides[side].shortName];
    if (!practice && st.activeFolder) crumbParts.push(st.activeFolder);
    const crumbLine = element('div', 'ot-crumb-path', crumbParts.join('  ›  ') + '  ›');
    titleStack.append(crumbLine);

    if (practice && screen) {
      const headingRow = element('div', 'ot-stage-heading');
      headingRow.append(element('h1', '', screen.context));
      titleStack.append(headingRow);
    } else if (inlineEdit.kind === 'renameStageBook' && inlineEdit.bookId === st.activeBookId) {
      const form = element('form', 'ot-stage-rename');
      const input = element('input', 'ot-inline-input');
      input.type = 'text';
      input.maxLength = 80;
      input.value = st.activeBookName;
      let done = false;
      const finishRename = (v: string) => {
        if (done) return;
        done = true;
        inlineEdit = { kind: 'none' };
        if (v.trim() && v.trim() !== st.activeBookName) {
          void send('studioRenameBook', `${st.activeBookId}\n${v.trim()}`);
        } else {
          renderStageChrome(st);
        }
      };
      form.onsubmit = e => {
        e.preventDefault();
        finishRename(input.value);
      };
      input.onblur = () => finishRename(input.value);
      input.onkeydown = e => {
        if (e.key === 'Escape') {
          done = true;
          inlineEdit = { kind: 'none' };
          renderStageChrome(st);
        }
      };
      form.append(input);
      titleStack.append(form);
      window.setTimeout(() => input.select(), 0);
    } else {
      const headingRow = element('div', 'ot-stage-heading');
      const h1 = element('h1', '', st.activeBookName);
      const editBtn = element('button', 'ot-icon-btn ot-icon-btn--xs');
      editBtn.type = 'button';
      editBtn.title = i18n.renameAction;
      editBtn.setAttribute('aria-label', i18n.renameAction);
      editBtn.append(svgIcon('pencil'));
      editBtn.onclick = () => {
        inlineEdit = {
          kind: 'renameStageBook',
          bookId: st.activeBookId,
          currentName: st.activeBookName,
        };
        renderStageChrome(st);
      };
      headingRow.append(h1, editBtn);
      titleStack.append(headingRow);
    }
    leftGroup.append(titleStack);

    const metricsGroup = element('div', 'ot-stage__metrics');
    metricsGroup.hidden = practice && screen?.context !== st.activeBookName;
    metricsGroup.append(
      buildMetricBlock(
        i18n.coverageShort,
        st.coverage,
        'coverage',
        studioLabels().coverageHelp(st.settings.goal),
      ),
      buildMetricBlock(i18n.masteryShort, st.mastery, 'mastery', studioLabels().masteryHelp),
    );

    const gapBtn = element('button', 'ot-gap-pill');
    gapBtn.type = 'button';
    gapBtn.dataset.action = 'studioGap';
    gapBtn.append(svgIcon('next', 'ot-icon'), element('span', '', i18n.goToGap));
    gapBtn.title = screen?.guide?.help ?? '';
    gapBtn.hidden = st.mode !== 'studio' || st.savedMovesCount === 0;
    gapBtn.onclick = () => {
      activeTab = 'build';
      if (st.gapCount === 0 && st.savedMovesCount > 0) {
        showToast(
          st.unknownBranches ? studioLabels().noBookEvidence(st.unknownBranches) : i18n.allGapsCovered,
        );
        return;
      }
      gapOrigin = { path: screen?.guide?.here.moves ?? '', move: '' };
      void send('studioGap', '');
    };
    metricsGroup.append(gapBtn);
    stageTop.replaceChildren(leftGroup, metricsGroup);

    // Bottom Interactive Move Breadcrumb & Transport Bar
    const trailBar = element('div', 'ot-trail-bar');
    const chipsWrap = element('div', 'ot-trail-chips');

    const startChip = element('button', 'ot-chip' + (st.trail.length === 0 ? ' is-active' : ''));
    startChip.type = 'button';
    startChip.textContent = i18n.startChip;
    startChip.disabled = st.mode !== 'studio';
    startChip.onclick = () => void send('setPath', '');
    chipsWrap.append(startChip);

    const displaySteps =
      st.mode === 'studio' &&
      rememberedTrail.length > st.trail.length &&
      st.trail.every((step, idx) => rememberedTrail[idx]?.move === step.move)
        ? rememberedTrail
        : st.trail;

    displaySteps.forEach((step, idx) => {
      chipsWrap.append(element('span', 'ot-chip-sep', '›'));
      const isCurrent = idx === st.trail.length - 1;
      const isFuture = idx >= st.trail.length;
      const chip = element(
        'button',
        'ot-chip' + (isCurrent ? ' is-active' : '') + (isFuture ? ' is-future' : ''),
        step.chip,
      );
      chip.type = 'button';
      chip.disabled = st.mode !== 'studio';
      const pathMoves = displaySteps
        .slice(0, idx + 1)
        .map(s => s.move)
        .join(' ');
      chip.onclick = () => void send('setPath', pathMoves);
      chipsWrap.append(chip);
    });

    const transport = element('div', 'ot-transport');
    const canBack = st.mode === 'studio' && st.trail.length > 0;
    const canFwd = st.mode === 'studio' && displaySteps.length > st.trail.length;

    const btnFirst = transportButton('first', i18n.startChip, !canBack, () => void send('setPath', ''));
    const btnPrev = transportButton('prev', studioLabels().previousMove, !canBack, () => {
      const prevMoves = st.trail
        .slice(0, -1)
        .map(s => s.move)
        .join(' ');
      void send('setPath', prevMoves);
    });
    const btnNext = transportButton('next', studioLabels().nextMove, !canFwd, () => {
      const nextMoves = displaySteps
        .slice(0, st.trail.length + 1)
        .map(s => s.move)
        .join(' ');
      void send('setPath', nextMoves);
    });
    const btnLast = transportButton('last', studioLabels().lastMove, !canFwd, () => {
      const allMoves = displaySteps.map(s => s.move).join(' ');
      void send('setPath', allMoves);
    });
    const btnFlip = transportButton('flip', i18n.flipBoard, false, () => {
      boardFlipped = !boardFlipped;
      if (screen?.board) syncBoard(screen.board);
    });
    if (st.mode === 'studio') transport.append(btnFirst, btnPrev, btnNext, btnLast);
    transport.append(btnFlip);
    trailBar.append(chipsWrap, transport);
    trailBar.hidden = analysisActive;

    const utilityRow = element('div', 'ot-utility-row');
    const currentFen = screen?.board?.fen ?? st.position.fen;

    const analysisBtn = element(
      'button',
      'ot-util-tab' + (analysisActive ? ' is-active' : ''),
      i18n.analysisShort,
    );
    analysisBtn.type = 'button';
    analysisBtn.dataset.action = 'toggleAnalysis';
    analysisBtn.setAttribute('aria-pressed', String(analysisActive));
    analysisBtn.onclick = () => {
      if (analysisActive) exitAnalysisMode(true);
      else void enterAnalysisMode();
    };

    const sparBtn = element('button', 'ot-util-tab', i18n.sparBotShort);
    sparBtn.type = 'button';
    sparBtn.onclick = () => {
      const params = new URLSearchParams({
        fen: currentFen,
        color: side === 'black' ? 'black' : 'white',
      });
      location.assign(config.lobbyUrl + '?' + params.toString() + '#ai');
    };

    const masterGamesBtn = element(
      'button',
      'ot-util-tab' + (st.mode === 'model' ? ' is-active' : ''),
      i18n.masterGamesShort,
    );
    masterGamesBtn.type = 'button';
    masterGamesBtn.dataset.action = 'studioOpenModel';
    masterGamesBtn.onclick = () => {
      if (st.mode === 'model') void send('studioCloseModel');
      else void send('studioOpenModel');
    };

    utilityRow.append(analysisBtn, sparBtn, masterGamesBtn);
    stageBottom.replaceChildren(trailBar, utilityRow);
    const replay = screen?.replay;
    if (replay && !analysisActive) {
      const line = element('div', 'ot-line');
      const name = [newLine ? replay.newLine : '', screen?.board?.opening].filter(Boolean).join(' · ');
      line.append(element('strong', '', name));
      if (animationDuration()) {
        const playing = replayTimer !== undefined;
        const button = element('button', 'ot-route', playing ? replay.skip : replay.label);
        button.type = 'button';
        button.dataset.action = playing ? 'skipReplay' : 'replayLine';
        button.disabled = practiceIntroVisible;
        button.onclick = playing ? endReplay : playLine;
        line.append(button);
      }
      stageBottom.prepend(line);
      utilityRow.hidden = replayTimer !== undefined;
      if (replayTimer !== undefined) {
        chipsWrap
          .querySelectorAll('.ot-chip')
          .forEach((chip, index) => chip.classList.toggle('is-active', index === 0));
        btnFlip.disabled = true;
      }
    }

    // Keep current move chip scrolled into view
    window.requestAnimationFrame(() => {
      chipsWrap.querySelector<HTMLElement>('.ot-chip.is-active')?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    });
  }

  function buildMetricBlock(
    label: string,
    pct: number,
    tone: 'coverage' | 'mastery',
    tipText?: string,
  ): HTMLElement {
    const box = element('div', 'ot-metric');
    box.dataset.tone = tone;
    const labelRow = element('span', 'ot-metric__label');
    labelRow.append(element('span', '', label));
    if (tipText) {
      const tip = element('span', 'ot-info-tip');
      tip.tabIndex = 0;
      tip.setAttribute('aria-label', tipText);
      tip.append(svgIcon('info', 'ot-icon ot-info-icon'), element('span', 'ot-info-tip__bubble', tipText));
      labelRow.append(tip);
    }
    box.append(labelRow, element('strong', 'ot-metric__value', `${pct}%`), meter(pct, tone));
    return box;
  }

  function transportButton(
    icon: Parameters<typeof svgIcon>[0],
    label: string,
    disabled: boolean,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = element('button', 'ot-transport-btn');
    btn.type = 'button';
    btn.disabled = disabled;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.append(svgIcon(icon, 'ot-icon'));
    btn.onclick = onClick;
    return btn;
  }

  function renderInspector(st: StudioData) {
    const { i18n } = st;
    const effectiveTab: InspectorTab = st.mode === 'practice' ? 'practice' : activeTab;

    // Top Tabs
    const tabDefs: [InspectorTab, string][] = [
      ['build', i18n.buildExploreTab],
      [
        'practice',
        st.dueInBranch > 0 ? `${i18n.practiceBranchTab} (${st.dueInBranch})` : i18n.practiceBranchTab,
      ],
      ['games', st.games.tabLabel],
    ];
    tabsBar.replaceChildren(
      ...tabDefs.map(([id, label]) => {
        const btn = element(
          'button',
          'ot-tab' + (!analysisActive && effectiveTab === id ? ' is-active' : ''),
          label,
        );
        btn.type = 'button';
        btn.dataset.tab = id;
        btn.onclick = () => {
          if (analysisActive) exitAnalysisMode(true);
          if (id === 'practice') {
            if (st.mode === 'practice') return;
            if (st.savedMovesCount === 0) {
              showToast(i18n.emptyStudioHint);
              return;
            }
            void send('studioPractice', 'branch\nline');
            return;
          }
          activeTab = id;
          if (st.mode === 'practice') void send('exitPractice');
          else if (st.mode === 'model') void send('studioCloseModel');
          else renderInspector(st);
        };
        return btn;
      }),
    );

    if (analysisActive) {
      inspectorBody.replaceChildren(analysisPanelHost);
      return;
    }

    if (st.mode === 'practice' && screen) {
      inspectorBody.replaceChildren(renderPracticeInspector(st, screen));
      return;
    }
    if (st.mode === 'model' && screen) {
      inspectorBody.replaceChildren(renderModelInspector(st, screen));
      return;
    }
    if (activeTab === 'games') {
      inspectorBody.replaceChildren(renderGamesInspector(st));
      return;
    }
    inspectorBody.replaceChildren(...renderBuildExploreInspector(st));
  }

  function renderBuildExploreInspector(st: StudioData): HTMLElement[] {
    const { i18n, position } = st;
    const nodes: HTMLElement[] = [];

    // 1. Position Context Banner
    const posCard = element('div', 'ot-pos-card');
    posCard.append(element('h3', 'ot-pos-card__title', position.turnHeader));
    const subParts = [position.encounterText];
    if (st.savedMovesCount > 0 && !screen?.guide?.gap) subParts.push(i18n.autoSaved);
    posCard.append(element('p', 'ot-pos-card__sub', subParts.join(' · ')));

    if (!position.ownTurn && position.opponentHint) {
      posCard.append(element('p', 'ot-pos-card__hint', position.opponentHint));
    } else if (st.savedMovesCount === 0 && st.trail.length === 0) {
      posCard.append(element('p', 'ot-pos-card__hint', i18n.emptyStudioHint));
    }
    const guide = screen?.guide;
    if (guide?.orders.length) posCard.append(showOrders(guide, moves => void send('setPath', moves)));
    if (guide?.gap) {
      posCard.append(element('strong', 'ot-pos-alert is-gap', guide.gap));
      if (gapOrigin) {
        const back = element('button', 'ot-route', guide.back);
        back.type = 'button';
        back.onclick = () => {
          if (!gapOrigin) return;
          expandMove = gapOrigin.move;
          void send('setPath', gapOrigin.path);
          gapOrigin = undefined;
        };
        posCard.append(back);
      }
    }
    if (position.belowGoal) {
      posCard.append(element('div', 'ot-pos-alert is-muted', position.belowGoalText));
    }
    if (position.noMasterData) {
      posCard.append(element('div', 'ot-pos-alert is-muted', position.noMasterDataText));
    }
    nodes.push(posCard);

    // 2. IN YOUR REPERTOIRE (N) — Own-turn saved answers
    if (st.savedAtPosition.length > 0 && position.ownTurn) {
      const repSection = element('section', 'ot-section');
      const repHead = element('div', 'ot-section__head');
      repHead.append(element('span', 'ot-section-kicker', i18n.inYourRepertoire));
      repSection.append(repHead);

      const savedList = element('div', 'ot-saved-list');
      for (const item of st.savedAtPosition) {
        savedList.append(renderSavedMoveCard(st, item));
      }
      repSection.append(savedList);
      nodes.push(repSection);
    }

    // 3. MASTER DATABASE CANDIDATES
    const candSection = element('section', 'ot-section');
    const candHead = element('div', 'ot-section__head');
    candHead.append(element('span', 'ot-section-kicker', i18n.masterCandidates));

    const wdlToggleWrap = element('div', 'ot-wdl-toggle');
    wdlToggleWrap.append(
      element(
        'span',
        'ot-wdl-label',
        `${i18n.wdlStats}: ${wdlStatsOn ? studioLabels().statsOn : studioLabels().statsOff}`,
      ),
      toggleSwitch(wdlStatsOn, i18n.wdlStats, next => {
        wdlStatsOn = next;
        renderInspector(st);
      }),
    );
    candHead.append(wdlToggleWrap);
    candSection.append(candHead);

    const candCard = element('div', 'ot-candidates-card');
    for (const cand of st.candidates) {
      candCard.append(renderCandidateRow(st, cand));
    }

    const candFooter = element('div', 'ot-candidates-footer');
    if (st.hiddenCandidatesCount > 0 || st.moreExpanded) {
      const moreBtn = element('button', 'ot-more-link');
      moreBtn.type = 'button';
      moreBtn.dataset.action = 'studioMore';
      moreBtn.append(element('span', '', st.moreLabel), svgIcon('chevronDown', 'ot-icon'));
      if (st.moreExpanded) moreBtn.classList.add('is-expanded');
      moreBtn.onclick = () => void send('studioMore');
      candFooter.append(moreBtn);
    } else {
      candFooter.append(element('span'));
    }

    const autofillBtn = element('button', 'ot-autofill-btn');
    autofillBtn.type = 'button';
    autofillBtn.dataset.action = 'studioAutofill';
    autofillBtn.append(svgIcon('sparkles', 'ot-icon'), element('span', '', i18n.autofillBranch));
    autofillBtn.onclick = () => void send('studioAutofill', 'branch');
    candFooter.append(autofillBtn);

    candCard.append(candFooter);
    candSection.append(candCard);
    nodes.push(candSection);

    // 4. Pinned Position Note Card
    nodes.push(renderPositionNoteCard(st), openingGuide);
    return nodes;
  }

  function renderSavedMoveCard(st: StudioData, item: StudioSavedMove): HTMLElement {
    const { i18n } = st;
    const card = element('div', 'ot-saved-card' + (item.paused ? ' is-paused' : ''));
    attachHoverPreview(card, item.move);
    card.onclick = () => void send('studioPlay', item.move);

    const checkIcon = svgIcon('checkCircle', 'ot-icon ot-saved-check');

    const copy = element('div', 'ot-saved-copy');
    const titleText = item.name ? `${item.notation} — ${item.name}` : item.notation;
    copy.append(element('strong', 'ot-saved-title', titleText));
    if (item.idea) copy.append(element('p', 'ot-saved-idea', item.idea));
    else if (item.paused) copy.append(element('p', 'ot-saved-idea', i18n.pausedMove));

    const masteryBox = element('div', 'ot-saved-mastery');
    masteryBox.append(
      element('span', 'ot-metric__label', i18n.masteryShort),
      element('strong', 'ot-saved-mastery__val', `${item.mastery}%`),
      meter(item.mastery, 'mastery'),
    );

    const activeSwitch = toggleSwitch(!item.paused, item.paused ? i18n.enable : i18n.disable, () => {
      void send('toggleAnswer', item.move);
    });

    const moreBtn = element('button', 'ot-row-action is-visible');
    moreBtn.type = 'button';
    moreBtn.setAttribute('aria-label', item.notation);
    moreBtn.append(svgIcon('dots', 'ot-icon'));
    moreBtn.onclick = e => {
      e.stopPropagation();
      openFloatingMenu(moreBtn, menu => {
        menu.append(
          menuButton(i18n.practiceHere, 'play', () => {
            void send('studioPractice', `move:${item.move}\nline`);
          }),
          menuButton(
            item.paused ? i18n.enable : i18n.disable,
            'checkCircle',
            () => void send('toggleAnswer', item.move),
          ),
          menuButton(i18n.deleteMoveBranch, 'trash', () => void send('studioDeleteMove', item.move), true),
        );
      });
    };

    const guide = screen?.guide;
    card.append(checkIcon, copy, activeSwitch, moreBtn);
    if (guide?.rows[item.move]) {
      card.title = i18n.masteryShort + ' ' + item.mastery + '%';
      card.append(showBranch(guide, item.move, moves => openGap(item.move, moves), expandMove === item.move));
    } else if (!item.paused) card.insertBefore(masteryBox, activeSwitch);
    return card;
  }

  function renderCandidateRow(st: StudioData, cand: StudioCandidate): HTMLElement {
    const { i18n, position } = st;
    const row = element('div', 'ot-cand-row' + (cand.excluded ? ' is-excluded' : ''));
    row.dataset.move = cand.move;
    attachHoverPreview(row, cand.move);
    row.onclick = () => void send('studioPlay', cand.move);

    const left = element('div', 'ot-cand-left');
    left.append(element('strong', 'ot-cand-notation', cand.notation));
    const subParts = cand.excluded
      ? [i18n.excluded]
      : [cand.name ?? cand.idea ?? '', !position.ownTurn ? cand.encounterText : ''].filter(Boolean);
    if (subParts.length > 0) left.append(element('span', 'ot-cand-name', subParts.join(' · ')));

    const statsCol = element('div', 'ot-cand-stats');
    const shareWrap = element('div', 'ot-cand-share');
    shareWrap.append(element('strong', '', `${cand.share}%`));
    statsCol.append(shareWrap);

    if (wdlStatsOn && cand.results) {
      const { red, draws, black, description, sample } = cand.results;
      const tot = Math.max(1, red + draws + black);
      const rPct = Math.round((red * 100) / tot);
      const dPct = Math.round((draws * 100) / tot);
      const bPct = Math.max(0, 100 - rPct - dPct);

      const barGroup = element('div', 'ot-wdl-group');
      barGroup.title = `${sample} · ${description}`;
      const bar = outcomeBar(red, draws, black);
      bar.setAttribute('role', 'img');
      bar.setAttribute('aria-label', description);

      const legend = element('div', 'ot-wdl-nums');
      legend.append(
        element('span', '', `${rPct}%`),
        element('span', '', `${dPct}%`),
        element('span', '', `${bPct}%`),
      );
      barGroup.append(bar, legend);
      statsCol.append(barGroup);
    }

    const actionCol = element('div', 'ot-cand-actions');
    if (position.ownTurn) {
      const addBtn = element('button', 'ot-add-btn', i18n.addMoveShort);
      addBtn.type = 'button';
      addBtn.dataset.action = 'studioAddMove';
      addBtn.dataset.value = cand.move;
      addBtn.onclick = e => {
        e.stopPropagation();
        void send('studioAddMove', cand.move);
      };
      actionCol.append(addBtn);
    } else {
      if (cand.covered && !screen?.guide?.rows[cand.move]?.progress) {
        actionCol.append(element('span', 'ot-status-pill is-covered', i18n.coveredBadge));
      } else if (cand.gap) {
        actionCol.append(element('span', 'ot-status-pill is-gap', i18n.gapBadge));
      }
      const exBtn = element('button', 'ot-icon-btn ot-icon-btn--xs ot-exclude-btn');
      exBtn.type = 'button';
      exBtn.title = cand.excluded ? i18n.restore : i18n.exclude;
      exBtn.setAttribute('aria-label', cand.excluded ? i18n.restore : i18n.exclude);
      exBtn.append(svgIcon('ban', 'ot-icon'));
      exBtn.onclick = e => {
        e.stopPropagation();
        void send('exclude', cand.move);
      };
      actionCol.append(exBtn);
    }

    row.append(left, statsCol, actionCol);
    const guide = screen?.guide;
    if (guide?.rows[cand.move] && !cand.gap)
      row.append(showBranch(guide, cand.move, moves => openGap(cand.move, moves), expandMove === cand.move));
    return row;
  }

  function renderPositionNoteCard(st: StudioData): HTMLElement {
    const { i18n, position } = st;
    if (noteDraftBookId !== st.activeBookId || noteDraftFen !== position.fen) {
      noteDraftBookId = st.activeBookId;
      noteDraftFen = position.fen;
      noteDraftText = position.note;
    }
    const card = element('div', 'ot-note-card');
    const head = element('div', 'ot-note-card__head');
    const titleWrap = element('span', 'ot-note-card__title');
    titleWrap.append(svgIcon('pencil', 'ot-icon'), element('span', '', i18n.note));

    const saveBtn = element('button', 'ot-note-save', config.save);
    saveBtn.type = 'button';
    saveBtn.hidden = noteDraftText === position.note;

    head.append(titleWrap, saveBtn);

    const textarea = element('textarea', 'ot-note-input');
    textarea.rows = 2;
    textarea.maxLength = 1500;
    textarea.placeholder = `${i18n.note}…`;
    textarea.value = noteDraftText;

    const commitNote = () => {
      if (textarea.value.trim() !== position.note.trim()) {
        noteDraftText = textarea.value;
        void send('note', textarea.value);
      }
    };

    textarea.oninput = () => {
      noteDraftText = textarea.value;
      saveBtn.hidden = textarea.value.trim() === position.note.trim();
    };
    textarea.onblur = () => commitNote();
    saveBtn.onclick = () => commitNote();

    card.append(head, textarea);
    return card;
  }

  function renderPracticeInspector(st: StudioData, scr: Screen): HTMLElement {
    const { i18n } = st;
    const wrap = element('div', 'ot-practice-panel');

    const head = element('div', 'ot-practice-panel__head');
    head.append(element('h3', '', scr.title));

    const rightControls = element('div', 'ot-practice-panel__meta');
    if (scr.counters?.length) {
      const countersEl = element('div', 'ot-counters');
      countersEl.append(...scr.counters.map(badge));
      rightControls.append(countersEl);
    }
    const exitBtn = element('button', 'ot-ghost-btn');
    exitBtn.type = 'button';
    exitBtn.dataset.action = 'exitPractice';
    exitBtn.append(svgIcon('close', 'ot-icon'), element('span', '', i18n.exitPractice));
    exitBtn.onclick = () => {
      activeTab = 'build';
      void send('exitPractice');
    };
    rightControls.append(exitBtn);
    head.append(rightControls);
    wrap.append(head);

    if (replayTimer !== undefined) {
      reviewMessage.remove();
      return wrap;
    }
    const instructions = scr.screen === 'review' ? reviewMessage : wrap;
    if (instructions === reviewMessage) {
      placeReviewMessage(head);
      reviewMessage.replaceChildren();
    }
    if (scr.body) instructions.append(element('p', 'ot-practice-prompt', scr.body));
    for (const infoText of scr.info) instructions.append(element('div', 'ot-pos-alert', infoText));

    if (scr.recall) {
      const recallBox = element('div', 'ot-recall-card');
      recallBox.append(element('strong', 'ot-recall-notation', scr.recall.notation));
      const copy = element('div', 'ot-recall-copy');
      if (scr.recall.name) copy.append(element('strong', '', scr.recall.name));
      if (scr.recall.detail) copy.append(element('p', '', scr.recall.detail));
      recallBox.append(copy);
      wrap.append(recallBox);
    }

    const actionsWrap = element('div', 'ot-practice-actions');
    for (const act of scr.actions) {
      if (act.id === 'home' || act.id === 'book' || act.id === 'inspectReview') continue;
      if (act.kind === 'heading' && act.percent !== undefined) {
        const meterCard = element('div', 'ot-results-meter');
        const mHead = element('div', 'ot-results-meter__head');
        mHead.append(element('span', '', act.label), element('strong', '', `${act.percent}%`));
        meterCard.append(mHead, meter(act.percent, act.tone ?? 'mastery'));
        wrap.append(meterCard);
        continue;
      }
      if (act.kind === 'heading') {
        wrap.append(element('div', 'ot-section-kicker', act.label));
        continue;
      }
      if (act.kind === 'fact') {
        wrap.append(element('p', 'ot-practice-fact', act.label));
        continue;
      }
      const btn = element(
        'button',
        'ot-action-btn' + (act.kind === 'primary' || act.id === 'hint' ? ' is-primary' : ''),
      );
      btn.type = 'button';
      btn.dataset.action = act.id;
      btn.dataset.value = act.value;
      if (act.id === 'hint') btn.append(svgIcon('hint', 'ot-icon'));
      else if (act.id === 'reveal') btn.append(svgIcon('eye', 'ot-icon'));
      btn.append(element('span', '', act.label));
      btn.onclick = () => {
        if (act.id === 'gapsIntro') void send('exitPractice');
        else void send(act.id, act.value);
      };
      actionsWrap.append(btn);
    }

    if (scr.info.length > 0 || scr.screen === 'feedback') {
      const studyBtn = element('button', 'ot-action-btn');
      studyBtn.type = 'button';
      studyBtn.dataset.action = 'studyPracticePosition';
      studyBtn.append(svgIcon('sparkles', 'ot-icon'), element('span', '', studioLabels().studyPosition));
      studyBtn.onclick = () => void enterAnalysisMode();
      actionsWrap.append(studyBtn);
    }

    if (scr.screen === 'results') {
      const doneBtn = element('button', 'ot-action-btn is-primary', i18n.backToStudio);
      doneBtn.type = 'button';
      doneBtn.onclick = () => {
        activeTab = 'build';
        void send('exitPractice');
      };
      actionsWrap.append(doneBtn);
    }

    wrap.append(actionsWrap);
    if (scr.hintHelp) wrap.append(element('small', 'ot-hint-help', scr.hintHelp));

    if (scr.screen === 'review' || scr.screen === 'feedback') {
      const editStudioBtn = element('button', 'ot-edit-pos-link');
      editStudioBtn.type = 'button';
      editStudioBtn.append(svgIcon('pencil', 'ot-icon'), element('span', '', i18n.editInStudio));
      editStudioBtn.onclick = () => {
        if (scr.screen === 'review' && !window.confirm(i18n.editInStudioConfirm)) return;
        activeTab = 'build';
        void send('studioEditCard');
      };
      wrap.append(editStudioBtn);
    }

    return wrap;
  }

  function renderModelInspector(st: StudioData, scr: Screen): HTMLElement {
    const { i18n } = st;
    const wrap = element('div', 'ot-model-panel');

    const head = element('div', 'ot-practice-panel__head');
    head.append(element('h3', '', scr.title));
    const backBtn = element('button', 'ot-ghost-btn');
    backBtn.type = 'button';
    backBtn.append(svgIcon('close', 'ot-icon'), element('span', '', i18n.backToStudio));
    backBtn.onclick = () => void send('studioCloseModel');
    head.append(backBtn);
    wrap.append(head);

    if (scr.body) wrap.append(element('p', 'ot-practice-prompt', scr.body));
    for (const infoText of scr.info) {
      wrap.append(element('p', 'ot-practice-fact', infoText));
    }

    if (scr.screen === 'model') {
      const list = element('div', 'ot-games-list');
      for (const g of st.modelList) {
        const row = element('button', 'ot-game-row');
        row.type = 'button';
        row.dataset.action = 'modelOpen';
        row.dataset.value = g.id;
        row.append(element('strong', '', g.players), svgIcon('chevronRight', 'ot-icon'));
        row.onclick = () => void send('modelOpen', g.id);
        list.append(row);
      }
      wrap.append(list);
    } else {
      const controls = element('div', 'ot-practice-actions');
      for (const act of scr.actions) {
        if (act.id === 'returnMenu') continue;
        const btn = element('button', 'ot-action-btn' + (act.kind === 'primary' ? ' is-primary' : ''));
        btn.type = 'button';
        btn.dataset.action = act.id;
        btn.textContent = act.label;
        btn.onclick = () => {
          if (act.id === 'game') {
            location.assign(config.analysisUrl + '?' + new URLSearchParams({ game: act.value }).toString());
          } else {
            void send(act.id, act.value);
          }
        };
        controls.append(btn);
      }
      wrap.append(controls);
    }
    return wrap;
  }

  function renderGamesInspector(st: StudioData): HTMLElement {
    const { i18n, games } = st;
    const wrap = element('div', 'ot-games-panel');

    const intro = element('div', 'ot-pos-card');
    intro.append(
      element('h3', 'ot-pos-card__title', `${st.activeBookName} · ${games.tabLabel}`),
      element('p', 'ot-pos-card__sub', i18n.compareGames),
    );
    wrap.append(intro);

    if (!games.signedIn) {
      const signInBtn = element('button', 'ot-action-btn is-primary', i18n.sync);
      signInBtn.type = 'button';
      signInBtn.onclick = signIn;
      wrap.append(signInBtn);
      return wrap;
    }

    if (games.items.length === 0) {
      wrap.append(element('p', 'ot-empty-msg', i18n.noFinishedGames));
      return wrap;
    }

    const list = element('div', 'ot-games-list');
    for (const item of games.items) {
      const row = element('button', 'ot-game-card' + (item.departed ? ' is-deviation' : ''));
      row.type = 'button';
      const top = element('div', 'ot-game-card__top');
      top.append(
        element('strong', '', item.opponent),
        element(
          'span',
          'ot-status-pill ' + (item.departed ? 'is-gap' : 'is-covered'),
          item.departed ? i18n.gapBadge : i18n.coveredBadge,
        ),
      );
      row.append(top, element('p', '', item.detail));
      row.onclick = () => {
        if (item.departed) {
          activeTab = 'build';
          void send('studioGameGap', item.id);
        } else {
          location.assign('/' + encodeURIComponent(item.id));
        }
      };
      list.append(row);
    }
    wrap.append(list);
    return wrap;
  }

  function renderModal() {
    const st = screen?.studio;
    if (!st) return;
    const { i18n } = st;

    // Auto-show Autofill dialog when fill state is active
    if (st.fill.active) {
      const box = element('div', 'ot-modal__content');
      const head = buildModalHeader(i18n.autofill, () => void send('discardFill'));
      const body = element('div', 'ot-modal__body');
      body.append(
        element('p', 'ot-modal__desc', i18n.fillHelp),
        element('p', 'ot-fill-status', st.fill.progressText ?? ''),
        meter(st.fill.percent ?? 0, 'coverage'),
      );
      const foot = element('div', 'ot-modal__footer');
      const cancelBtn = element('button', 'ot-action-btn', i18n.discard);
      cancelBtn.type = 'button';
      cancelBtn.onclick = () => void send('discardFill');
      foot.append(cancelBtn);

      if (!st.fill.done) {
        const toggleRunBtn = element('button', 'ot-action-btn', st.fill.running ? i18n.pause : i18n.resume);
        toggleRunBtn.type = 'button';
        toggleRunBtn.onclick = () => void send(st.fill.running ? 'pause' : 'fillStep');
        foot.append(toggleRunBtn);
      }
      if ((st.fill.drafts ?? 0) > 0) {
        const applyBtn = element('button', 'ot-action-btn is-primary', i18n.copy);
        applyBtn.type = 'button';
        applyBtn.dataset.action = 'applyFill';
        applyBtn.onclick = () => void send('applyFill');
        foot.append(applyBtn);
      }
      box.append(head, body, foot);
      dialog.replaceChildren(box);
      if (!dialog.open) dialog.showModal();
      return;
    }

    if (modalState.type === 'none') {
      if (dialog.open) dialog.close();
      dialog.replaceChildren();
      return;
    }

    if (modalState.type === 'settings') {
      const box = element('div', 'ot-modal__content ot-modal__content--wide');
      const head = buildModalHeader(i18n.settings, closeModal);
      const body = element('div', 'ot-modal__body');

      // Section 1: Repertoire settings
      const repSec = element('div', 'ot-settings-group');
      repSec.append(element('h4', '', `${i18n.repertoireSettings} — ${st.activeBookName}`));

      const nameRow = element('div', 'ot-settings-field');
      nameRow.append(element('label', '', i18n.name));
      const nameForm = element('form', 'ot-settings-inline');
      const nameInput = element('input', 'ot-input');
      nameInput.type = 'text';
      nameInput.maxLength = 80;
      nameInput.value = st.activeBookName;
      const nameSave = element('button', 'ot-action-btn', config.save);
      nameSave.type = 'submit';
      nameForm.onsubmit = e => {
        e.preventDefault();
        if (nameInput.value.trim()) {
          void send('studioRenameBook', `${st.activeBookId}\n${nameInput.value.trim()}`);
        }
      };
      nameForm.append(nameInput, nameSave);
      nameRow.append(nameForm);
      repSec.append(nameRow);

      const sideFolders = st.sides[st.activeSide].folders;
      if (sideFolders.length > 0 || st.activeFolder !== '') {
        const folderRow = element('div', 'ot-settings-field');
        folderRow.append(element('label', '', i18n.folder));
        const select = element('select', 'ot-select');
        const rootOpt = element('option', '', i18n.noFolderRoot);
        rootOpt.value = '';
        rootOpt.selected = st.activeFolder === '';
        select.append(rootOpt);
        for (const f of sideFolders) {
          const opt = element('option', '', f.name);
          opt.value = f.name;
          opt.selected = st.activeFolder === f.name;
          select.append(opt);
        }
        select.onchange = () => void send('studioMoveBook', `${st.activeBookId}\n${select.value}`);
        folderRow.append(select);
        repSec.append(folderRow);
      }

      const goalField = element('div', 'ot-settings-field');
      goalField.append(element('label', '', i18n.targetCoverage));
      const goalPills = element('div', 'ot-pill-grid');
      for (const opt of st.settings.goalOptions) {
        const p = element(
          'button',
          'ot-choice-pill' + (st.settings.goal === opt.value ? ' is-selected' : ''),
          `1 / ${opt.value}`,
        );
        p.type = 'button';
        p.title = opt.label;
        p.onclick = () => void send('goal', String(opt.value));
        goalPills.append(p);
      }
      goalField.append(goalPills);
      repSec.append(goalField);

      if (st.settings.generatedCount > 0) {
        const removeFillBtn = element('button', 'ot-action-btn is-danger', i18n.removeFill);
        removeFillBtn.type = 'button';
        removeFillBtn.onclick = () => {
          if (window.confirm(i18n.removeFillHelp)) void send('studioRemoveFill');
        };
        repSec.append(removeFillBtn);
      }

      // Section 2: Global Practice Preferences
      const globalSec = element('div', 'ot-settings-group');
      globalSec.append(element('h4', '', i18n.globalPracticeSettings));

      const dailyField = element('div', 'ot-settings-field');
      dailyField.append(element('label', '', i18n.dailyTarget));
      const dailyPills = element('div', 'ot-pill-grid');
      for (const opt of st.settings.dailyOptions) {
        const p = element(
          'button',
          'ot-choice-pill' + (st.settings.dailyGoal === opt.value ? ' is-selected' : ''),
          opt.label,
        );
        p.type = 'button';
        p.onclick = () => void send('dailyGoal', String(opt.value));
        dailyPills.append(p);
      }
      dailyField.append(dailyPills);
      globalSec.append(dailyField);

      const seqField = element('div', 'ot-settings-field');
      seqField.append(element('label', '', i18n.practicePath));
      const seqList = element('div', 'ot-radio-list');
      for (const opt of st.settings.practicePathOptions) {
        const p = element(
          'button',
          'ot-radio-item' + (st.settings.practicePath === opt.value ? ' is-selected' : ''),
          opt.label,
        );
        p.type = 'button';
        p.onclick = () => void send('practicePath', opt.value);
        seqList.append(p);
      }
      seqField.append(seqList);
      globalSec.append(seqField);

      const fbField = element('div', 'ot-settings-field');
      fbField.append(element('label', '', i18n.feedbackMode));
      const fbList = element('div', 'ot-radio-list');
      for (const opt of st.settings.feedbackModeOptions) {
        const p = element(
          'button',
          'ot-radio-item' + (st.settings.feedbackMode === opt.value ? ' is-selected' : ''),
          opt.label,
        );
        p.type = 'button';
        p.onclick = () => void send('feedbackMode', opt.value);
        fbList.append(p);
      }
      fbField.append(fbList);
      globalSec.append(fbField);

      body.append(repSec, globalSec);
      box.append(head, body);
      dialog.replaceChildren(box);
      return;
    }

    if (modalState.type === 'starters') {
      const box = element('div', 'ot-modal__content ot-modal__content--wide');
      const head = buildModalHeader(`${i18n.starterTemplates} (${st.activeSideLabel})`, closeModal);
      const body = element('div', 'ot-modal__body');
      body.append(element('p', 'ot-modal__desc', i18n.libraryText));

      const grid = element('div', 'ot-starters-list');
      for (const item of st.starters) {
        const card = element('div', 'ot-starter-card');
        const info = element('div', 'ot-starter-card__info');
        info.append(element('strong', '', item.name), element('p', '', item.idea));
        const addBtn = element('button', 'ot-add-btn is-solid', i18n.copy);
        addBtn.type = 'button';
        addBtn.dataset.action = 'studioApplyStarter';
        addBtn.dataset.value = item.id;
        addBtn.onclick = () => {
          closeModal();
          activeTab = 'build';
          void send('studioApplyStarter', item.id);
        };
        card.append(info, addBtn);
        grid.append(card);
      }
      body.append(grid);
      box.append(head, body);
      dialog.replaceChildren(box);
      return;
    }

    if (modalState.type === 'deleteBook') {
      const targetBook = modalState.book;
      const box = element('div', 'ot-modal__content');
      const head = buildModalHeader(i18n.deleteRepertoire, closeModal);
      const body = element('div', 'ot-modal__body');
      body.append(element('p', 'ot-modal__desc', `${targetBook.name} — ${targetBook.detail}`));
      const foot = element('div', 'ot-modal__footer');
      const cancelBtn = element('button', 'ot-action-btn', i18n.cancel);
      cancelBtn.type = 'button';
      cancelBtn.onclick = closeModal;
      const delBtn = element('button', 'ot-action-btn is-danger', i18n.deleteRepertoire);
      delBtn.type = 'button';
      delBtn.onclick = () => {
        closeModal();
        void send('studioDeleteBook', targetBook.id);
      };
      foot.append(cancelBtn, delBtn);
      box.append(head, body, foot);
      dialog.replaceChildren(box);
      return;
    }

    if (modalState.type === 'deleteFolder') {
      const { side, folder } = modalState;
      const box = element('div', 'ot-modal__content');
      const head = buildModalHeader(`${i18n.deleteFolder} — ${folder.name}`, closeModal);
      const body = element('div', 'ot-modal__body');
      const stack = element('div', 'ot-modal-stack');

      const keepBtn = element('button', 'ot-action-btn is-primary', i18n.deleteFolderKeep);
      keepBtn.type = 'button';
      keepBtn.onclick = () => {
        closeModal();
        void send('studioDeleteFolder', `${side}\n${folder.name}\nkeep`);
      };

      const delAllBtn = element('button', 'ot-action-btn is-danger', i18n.deleteFolderAll);
      delAllBtn.type = 'button';
      delAllBtn.onclick = () => {
        closeModal();
        void send('studioDeleteFolder', `${side}\n${folder.name}\ndeleteBooks`);
      };

      const cancelBtn = element('button', 'ot-action-btn', i18n.cancel);
      cancelBtn.type = 'button';
      cancelBtn.onclick = closeModal;

      stack.append(keepBtn, delAllBtn, cancelBtn);
      body.append(stack);
      box.append(head, body);
      dialog.replaceChildren(box);
    }
  }

  function buildModalHeader(titleText: string, onClose: () => void): HTMLElement {
    dialog.setAttribute('aria-label', titleText);
    dialog.oncancel = event => {
      event.preventDefault();
      onClose();
    };
    const head = element('header', 'ot-modal__header');
    head.append(element('h3', '', titleText));
    const closeBtn = element('button', 'ot-icon-btn ot-icon-btn--sm');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', i18n.site.close);
    closeBtn.append(svgIcon('close'));
    closeBtn.onclick = onClose;
    head.append(closeBtn);
    return head;
  }

  function renderStudio() {
    const st = screen?.studio;
    if (!st) return;
    if (st.activeSide !== lastSide) {
      lastSide = st.activeSide;
      boardFlipped = false;
    }
    if (
      st.trail.length >= rememberedTrail.length ||
      !st.trail.every((step, idx) => rememberedTrail[idx]?.move === step.move)
    ) {
      rememberedTrail = [...st.trail];
    }
    root.dataset.screen = screen?.screen ?? 'studio';
    root.dataset.mode = st.mode;
    syncLayoutClasses();
    renderSidebar(st);
    renderStageChrome(st);
    renderInspector(st);
    renderModal();
  }

  async function paint(next: Screen, action: string, value: string) {
    const before = screen;
    const submittedMove = action === 'move' || action === 'studioPlay' ? value : undefined;
    const outcome = action === 'move' ? next.moveOutcome : undefined;
    if (next.studio?.mode === 'practice') next.studio.trail = next.board?.steps ?? [];
    const changedQuestion =
      action === 'studioPractice' ||
      action === 'advanceReview' ||
      action === 'repeat' ||
      outcome === 'accepted';
    newLine =
      !!next.replay &&
      changedQuestion &&
      !(
        before?.screen === 'lead' ||
        (before?.board?.side === next.board?.side &&
          (before?.screen === 'feedback' || before?.screen === 'review') &&
          continuesLine(before.board?.steps ?? [], submittedMove, next.board?.steps ?? []))
      );
    if (action !== 'setPath' && action !== 'studioGap' && action !== 'studioMore') gapOrigin = undefined;
    screen = next;
    hoveredMove = undefined;

    const enteringPractice =
      next.studio?.mode === 'practice' &&
      before?.studio?.mode !== 'practice' &&
      action !== 'view' &&
      next.screen !== 'results';
    if (next.studio?.mode !== 'practice') hidePracticeIntro();

    if (next.studio?.mode === 'practice' && before?.studio?.mode !== 'practice') {
      if (!drawerLayout.matches) sidebarCollapsed = true;
    } else if (next.studio?.mode === 'studio' && before?.studio?.mode === 'practice') {
      sidebarCollapsed = false;
    }

    if (action === 'selectBook' || action === 'selectSide' || action === 'studioCreateBook') {
      rememberedTrail = [];
    }

    if (enteringPractice && next.studio) {
      practiceSounds.start();
      showPracticeIntro(next.studio, next);
    } else if (outcome === 'incorrect') {
      practiceSounds.failure();
    } else if (next.screen === 'results' && before?.screen !== 'results') {
      practiceSounds.complete();
    }

    if (next.board) {
      const b = next.board;
      const intermediate = b.frames[b.frames.length - 2];
      const oldFen = before?.board?.fen;
      const duration = animationDuration();
      const isMoveAction = action === 'move' || action === 'studioPlay' || action === 'modelNext';
      const forward =
        !!oldFen && isMoveAction && b.fen !== oldFen && b.frames.some(f => f.from === oldFen) && duration > 0;

      if (outcome === 'retry') {
        // A prepared alternative can need another attempt without being a mistake.
        syncBoard(b);
      } else if (outcome === 'incorrect' && ground && submittedMove) {
        const wrongCoords = coordinateMove(submittedMove);
        ground.setInteraction({ mode: 'display' });
        if (wrongCoords?.[0] && wrongCoords[1]) {
          ground.setMarks([{ from: wrongCoords[0], to: wrongCoords[1], brush: 'red' }], 'annotation');
        }
        await new Promise(resolve => window.setTimeout(resolve, 550));
        ground.display(xiangqiPosition(b.fen, b.lastMove ?? undefined), { kind: 'backward' });
        syncBoard(b);
      } else if (outcome === 'accepted' && ground && oldFen && submittedMove) {
        // Animate the player's move landing on the star/target square, play move + Learn chime, then advance.
        ground.setInteraction({ mode: 'display' });
        ground.setMarks([], 'annotation');
        ground.display(applyLocalMove(oldFen, submittedMove), {
          kind: 'forward',
          effects: moveEffects(oldFen, submittedMove),
        });
        if (next.screen !== 'results') {
          window.setTimeout(() => practiceSounds.correct(), Math.min(180, duration));
        }
        const holdMs = Math.max(520, duration + 260);
        await new Promise(resolve => window.setTimeout(resolve, holdMs));
        syncBoard(b, false);
      } else {
        if (forward && ground && intermediate?.from === oldFen) {
          ground.display(xiangqiPosition(intermediate.fen, intermediate.move), {
            kind: 'forward',
            effects: moveEffects(oldFen, intermediate.move),
          });
          await new Promise(resolve => window.setTimeout(resolve, duration));
        }
        const finalEffects = isMoveAction
          ? forward
            ? moveEffects(
                intermediate?.from === oldFen ? intermediate.fen : oldFen,
                b.lastMove ?? submittedMove,
              )
            : moveEffects(oldFen, submittedMove ?? b.lastMove)
          : undefined;
        syncBoard(b, forward, finalEffects);
      }
    }

    renderStudio();
    if (expandMove)
      inspectorBody
        .querySelector<HTMLElement>('[data-gaps][aria-expanded=true]')
        ?.scrollIntoView({ block: 'nearest' });
    expandMove = undefined;
    if (next.guide?.gap) inspectorBody.scrollTop = 0;
    if (newLine && next.replay?.auto && !enteringPractice) playLine();
    statusBox.replaceChildren();

    if (action === 'studioAddMove' || action === 'studioApplyStarter') {
      showToast(studioLabels().autoSaved);
    }

    if (next.advance) {
      advanceTimer = window.setTimeout(() => void send(next.advance!), 450);
    }
  }

  async function send(action: string, value = ''): Promise<void> {
    if (pending) return;
    if (replayTimer !== undefined) endReplay();
    if (analysisActive) exitAnalysisMode(false);
    window.clearTimeout(advanceTimer);
    pending = true;
    root.setAttribute('aria-busy', 'true');
    ground?.setInteraction({ mode: 'display' });
    try {
      const request = (cmd: string) =>
        fetch('/opening-trainer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({
            studio: true,
            language: document.body.lang,
            guest: guestKey(),
            revision: screen?.revision ?? 0,
            action: cmd,
            value,
          }),
        });
      let res = await request(action);
      if (res.status === 409) {
        action = 'view';
        res = await request(action);
      }
      if (!res.ok) throw new Error(String(res.status));
      await paint(await res.json(), action, value);
    } catch {
      const retry = element('button', 'ot-action-btn', config.retry);
      retry.type = 'button';
      retry.onclick = () => void send('view');
      statusBox.replaceChildren(element('p', '', config.error), retry);
      if (screen?.board) syncBoard(screen.board);
      else if (!screen) {
        openingGuide.open = true;
        inspectorBody.replaceChildren(pageHeading, openingGuide);
      }
    } finally {
      pending = false;
      root.removeAttribute('aria-busy');
    }
  }

  menuHover();
  void send('view');
}
