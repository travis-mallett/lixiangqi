import { boardPresentation } from '@lixiangqi/board';

import { createXiangqiBoard, xiangqiPosition } from '../../board';
import {
  replayXiangqiVariation,
  rootMoveLabels,
  type MoveLabels,
  rulesPositionKey,
  type RulesPosition,
  type VariationMove,
} from '../../game/xiangqiNotation';
import { licon } from '../../licon';
import { displayedEvaluation, evaluationShare, formatEvaluation, UNKNOWN_EVALUATION } from '../../notation';
import type { EngineScore } from '../../tree/native';
import type { Outcome } from '../../tree/types';
import stepwiseScroll from '../../view/stepwiseScroll';
import { chessDbEvaluation, type ChessDbScore } from '../chessDbScore';
import type { EngineAnalysis } from '../engines/pikafishProtocol';
import { initPvWrapToggle } from './pvWrap';
import { searchStatus } from './searchStatus';

export interface ExplorerMove extends ChessDbScore {
  move: string;
  notation: string;
  rank?: number;
  winrate?: number;
  note: string;
  pvMoves: string[];
  wxfMoves: string[];
}

export interface ExplorerResult {
  available: boolean;
  source: string;
  moves: ExplorerMove[];
  error?: string;
}

export interface AnalysisSuggestionElements {
  eval: HTMLElement;
  evalFill: HTMLElement;
  evalScore: HTMLElement;
  engineLines: HTMLElement;
  engineScore: HTMLElement;
  engineStatus: HTMLElement;
  cloudBadge: HTMLElement;
  moreLines: HTMLButtonElement;
}

export const MAX_PV_MOVES = 16;

export class AnalysisSuggestions {
  engineResult: EngineAnalysis | undefined;
  explorerResult: ExplorerResult | undefined;

  private play: ((moves: string[]) => void) | undefined;
  private fen: string;
  private position: RulesPosition;
  private readonly variations = new Map<string, VariationMove[]>();
  private readonly pending = new Map<string, string[]>();
  private readonly requests = new Set<string>();
  private readonly rootLabels = new Map<string, MoveLabels>();
  private readonly labelRequests = new Set<string>();
  private labelTimer?: ReturnType<typeof setTimeout>;
  private timer?: ReturnType<typeof setTimeout>;
  private dismissPreview?: () => void;
  private previewEnabled = true;
  private expanded = false;
  private lastEvaluation = UNKNOWN_EVALUATION;
  private updateArrows = (): void => undefined;
  private readonly lifetime = new window.AbortController();

  constructor(
    initialFen: string,
    private readonly orientation: () => 'red' | 'black',
    private readonly configuredMultiPv: () => number,
    private readonly elements: AnalysisSuggestionElements,
    private readonly notationStyle: () => 'english' | 'chinese' = () => 'english',
  ) {
    this.fen = initialFen;
    this.position = { initialFen, moves: [], ruleset: 'unrestricted-v1' };
    this.elements.engineLines.addEventListener('mouseleave', () => this.hidePreview(), {
      signal: this.lifetime.signal,
    });
    window.matchMedia('(max-width: 799px)').addEventListener(
      'change',
      event => {
        if (event.matches) this.hidePreview();
        this.render();
      },
      { signal: this.lifetime.signal },
    );
  }

  destroy(): void {
    this.lifetime.abort();
    clearTimeout(this.timer);
    clearTimeout(this.labelTimer);
    this.hidePreview();
  }

  setArrowRenderer(update: () => void): void {
    this.updateArrows = update;
  }

  setPosition(fen: string, position: RulesPosition, play: (moves: string[]) => void): void {
    this.engineResult = undefined;
    this.explorerResult = undefined;
    this.fen = fen;
    this.position = position;
    this.setEvaluation();
    this.pending.clear();
    this.labelRequests.clear();
    clearTimeout(this.labelTimer);
    clearTimeout(this.timer);
    this.play = play;
    this.expanded = false;
    this.render();
  }

  clearResults(): void {
    if (!this.engineResult && !this.explorerResult) return;
    this.engineResult = undefined;
    this.explorerResult = undefined;
    this.render();
  }

  resetEvaluation(): void {
    this.lastEvaluation = UNKNOWN_EVALUATION;
  }

  setOutcome({ winner }: Outcome): void {
    // Keep a finished position's result out of the score cache for the next move.
    this.resetEvaluation();
    this.elements.engineScore.removeAttribute('title');
    if (winner === 'red') this.displayScore('1-0', 100);
    else if (winner === 'black') this.displayScore('0-1', 0);
    else this.displayScore('½-½', 50);
  }

  setEvaluation(score?: EngineScore): void {
    this.lastEvaluation = displayedEvaluation(score, this.lastEvaluation);
    this.displayScore(formatEvaluation(this.lastEvaluation), evaluationShare(this.lastEvaluation));
  }

  private displayScore(text: string, redShare: number): void {
    this.elements.eval.classList.toggle('flipped', this.orientation() === 'black');
    this.elements.evalFill.style.setProperty('--xiangqi-eval-share', `${redShare}%`);
    this.elements.eval.setAttribute('aria-valuenow', redShare.toFixed(1));
    this.elements.eval.setAttribute('aria-valuetext', text);
    this.elements.engineScore.textContent = text;
    this.elements.evalScore.textContent = text;
  }

  renderEngine(result: EngineAnalysis, play: (moves: string[]) => void, final = false): void {
    this.elements.engineStatus.classList.remove('error');
    this.elements.engineStatus.textContent = searchStatus(result.depth, result.nodes, final);
    this.elements.engineScore.title =
      this.position.ruleset === 'banqi-taiwan-2014-v1'
        ? i18n.site.banqiEngineScore(i18n.site.banqiFirstSeat)
        : this.position.ruleset === 'jieqi-v1'
          ? i18n.site.jieqiAnalysisEstimate
          : '';
    this.setEvaluation(result.score);
    this.explorerResult = undefined;
    this.engineResult = result;
    this.play = play;
    this.render();
    if (this.position.ruleset === 'jieqi-v1') this.resolveRootLabels();
  }

  private resolveRootLabels(): void {
    clearTimeout(this.labelTimer);
    this.labelTimer = setTimeout(() => {
      const fen = this.fen;
      const moves = [
        ...new Set((this.engineResult?.lines ?? []).map(line => line.pvMoves[0]).filter(Boolean)),
      ]
        .filter(move => !this.rootLabels.has(`${fen}:${move}`) && !this.labelRequests.has(`${fen}:${move}`))
        .slice(0, 16);
      if (!moves.length) return;
      for (const move of moves) this.labelRequests.add(`${fen}:${move}`);
      void rootMoveLabels(fen, moves, this.lifetime.signal)
        .then(labels => {
          if (this.lifetime.signal.aborted) return;
          for (const [move, label] of Object.entries(labels)) this.rootLabels.set(`${fen}:${move}`, label);
          while (this.rootLabels.size > 256) this.rootLabels.delete(this.rootLabels.keys().next().value!);
          if (this.fen === fen) this.render();
        })
        .catch(() => {
          if (this.lifetime.signal.aborted || this.fen !== fen) return;
          this.elements.engineStatus.textContent = i18n.site.engineMoveLabelsFailed;
          this.elements.engineStatus.classList.add('error');
        });
    }, 180);
  }

  renderExplorer(result: ExplorerResult, play: (moves: string[]) => void): void {
    this.explorerResult = result;
    this.play = play;
    if (result.available && result.moves.length) {
      this.elements.engineStatus.classList.remove('error');
      this.elements.engineStatus.textContent = i18n.site.cloudAnalysis;
      this.setEvaluation(chessDbEvaluation(result.moves[0], this.fen));
    }
    this.render();
  }

  setPreviewEnabled(enabled: boolean): void {
    this.previewEnabled = enabled;
    if (!enabled) this.hidePreview();
  }

  toggleExpanded(): void {
    this.expanded = !this.expanded;
    this.render();
  }

  private render(): void {
    if (this.lifetime.signal.aborted) return;
    this.hidePreview();
    const cloudMoves = this.explorerResult?.available ? this.explorerResult.moves : [];
    const useCloud = cloudMoves.length > 0;
    this.elements.cloudBadge.hidden = !useCloud;
    const configuredRowCount = this.configuredMultiPv();
    const limit = this.expanded && !isMobileAnalysisLayout() ? 12 : configuredRowCount;
    const lines = this.elements.engineLines;
    const unused = Array.from(lines.querySelectorAll<HTMLDivElement>(':scope > .pv'));
    const rows: HTMLElement[] = useCloud
      ? cloudMoves.slice(0, limit).map(entry =>
          this.suggestionRow(
            {
              moves: entry.pvMoves?.length ? entry.pvMoves : [entry.move],
              notations: entry.wxfMoves?.length ? entry.wxfMoves : [entry.notation],
              value: formatEvaluation(chessDbEvaluation(entry, this.fen) ?? UNKNOWN_EVALUATION),
            },
            unused,
          ),
        )
      : (this.engineResult?.lines ?? [])
          .filter(line => line.pvMoves[0])
          .slice(0, configuredRowCount)
          .map(line =>
            this.suggestionRow(
              {
                moves: line.pvMoves,
                notations: line.wxfMoves.length ? line.wxfMoves : line.pvMoves,
                value: formatEvaluation(line.score),
              },
              unused,
            ),
          );
    for (const row of unused) row.remove();
    // Removing a focused button between Space down and up cancels its native click.
    // Move the other rows around it when the engine changes the ranking.
    let next = lines.firstElementChild;
    for (const row of rows) {
      if (row !== next && !row.contains(document.activeElement)) lines.insertBefore(row, next);
      next = row.nextElementSibling;
    }
    lines.hidden = !rows.length;
    this.elements.moreLines.hidden =
      isMobileAnalysisLayout() || !useCloud || cloudMoves.length <= configuredRowCount;
    this.elements.moreLines.setAttribute('aria-expanded', String(this.expanded));
    const moreLabel = this.expanded ? i18n.site.showFewerCloudMoves : i18n.site.showMoreCloudMoves;
    this.elements.moreLines.dataset.icon = this.expanded ? licon.UpTriangle : licon.DownTriangle;
    this.elements.moreLines.title = moreLabel;
    this.elements.moreLines.setAttribute('aria-label', moreLabel);
    this.updateArrows();
  }

  private suggestionRow(
    entry: { moves: string[]; notations: string[]; value: string },
    unused: HTMLDivElement[],
  ): HTMLDivElement {
    const index = unused.findIndex(row => row.dataset.uci === entry.moves[0]);
    const row = index < 0 ? document.createElement('div') : unused.splice(index, 1)[0];
    if (index < 0) {
      row.className = 'pv pv--nowrap';
      if (entry.moves[0]) row.dataset.uci = entry.moves[0];
      const wrapToggle = document.createElement('button');
      wrapToggle.className = 'pv-wrap-toggle';
      initPvWrapToggle(wrapToggle);
      row.append(wrapToggle);
    }

    // Keep the wrap button in place and replace the score, moves and handlers together.
    while (row.lastChild !== row.firstChild) row.lastChild!.remove();
    const value = document.createElement('strong');
    value.className = 'xiangqi-engine__score';
    value.textContent = entry.value;
    row.append(value, ...this.renderPvMoves(entry.moves, entry.notations));

    let pvIndex: number | null = null;
    let hovered: HTMLElement | null = null;
    const showIndex = (index: number): void => {
      if (!this.previewEnabled) return;
      const move = row.querySelector<HTMLElement>(`.pv-san[data-move-index="${index}"]`);
      if (!move?.dataset.fen || !move.dataset.uci) return this.hidePreview();
      pvIndex = index;
      this.showPreview(move.dataset.fen, move.dataset.uci);
    };
    row.onmouseover = event => {
      hovered = (event.target as HTMLElement).closest<HTMLElement>('.pv-san');
      pvIndex = null;
      if (hovered?.dataset.moveIndex !== undefined) showIndex(Number(hovered.dataset.moveIndex));
      else this.hidePreview();
    };
    const scrollPreview = stepwiseScroll(
      event => {
        if (pvIndex === null) return;
        if (event.deltaY < 0 && pvIndex > 0) pvIndex -= 1;
        else if (
          event.deltaY > 0 &&
          pvIndex < Math.min(entry.moves.length, entry.notations.length, MAX_PV_MOVES) - 1
        )
          pvIndex += 1;
        showIndex(pvIndex);
      },
      () => pvIndex === null,
      true,
    );
    row.onwheel = event => {
      if (this.dismissPreview) scrollPreview(event);
    };
    row.onpointerdown = event => {
      const target = event.target as HTMLElement;
      if (target.closest('.pv-wrap-toggle')) return;
      const move = target.closest<HTMLElement>('.pv-san');
      // Only a mouse click on the hovered move can confirm a visible wheel preview.
      const preview =
        event.pointerType === 'mouse' && this.dismissPreview && move === hovered ? pvIndex : null;
      const lastIndex = preview ?? Number(move?.dataset.moveIndex ?? 0);
      if (entry.moves.length > lastIndex) {
        this.play?.(entry.moves.slice(0, lastIndex + 1));
        this.hidePreview();
        event.preventDefault();
      }
    };
    return row;
  }

  private renderPvMoves(moves: string[], notations: string[]): HTMLElement[] {
    const elements: HTMLElement[] = [];
    const clipped = moves.slice(0, MAX_PV_MOVES);
    const key = JSON.stringify([this.position, clipped]);
    const positions = this.variations.get(key);
    if (
      !['jieqi-v1', 'banqi-taiwan-2014-v1'].includes(this.position.ruleset ?? '') &&
      !positions &&
      !this.requests.has(key)
    ) {
      this.pending.set(key, clipped);
      clearTimeout(this.timer);
      const positionKey = rulesPositionKey(this.position);
      const context = this.position;
      this.timer = setTimeout(() => {
        const wanted = [...this.pending];
        this.pending.clear();
        for (const [requestKey, variation] of wanted.slice(-12)) {
          this.requests.add(requestKey);
          void replayXiangqiVariation(context.initialFen, context.moves, context.ruleset, variation)
            .then(result => {
              if (this.lifetime.signal.aborted) return;
              this.variations.set(requestKey, result.moves);
              while (this.variations.size > 64) this.variations.delete(this.variations.keys().next().value!);
              if (rulesPositionKey(this.position) === positionKey) this.render();
            })
            .catch(error => {
              if (this.lifetime.signal.aborted) return;
              if (rulesPositionKey(this.position) === positionKey) {
                this.elements.engineStatus.textContent = error.message;
                this.elements.engineStatus.classList.add('error');
              }
            })
            .finally(() => this.requests.delete(requestKey));
        }
      }, 180);
    }
    let beforeFen = this.fen;
    const resolvedNotations = positions?.map(move => move.notation) ?? notations;
    const length = Math.min(moves.length, resolvedNotations.length, MAX_PV_MOVES);
    for (let index = 0; index < length; index += 1) {
      const prefix = pvMovePrefix(beforeFen, index);
      if (prefix) {
        const moveNumber = document.createElement('span');
        moveNumber.textContent = prefix;
        elements.push(moveNumber);
      }
      const move = document.createElement('span');
      move.className = 'pv-san';
      move.dataset.moveIndex = String(index);
      if (positions?.[index]) move.dataset.fen = positions[index].state.fen;
      move.dataset.uci = moves[index];
      const rootLabel = this.rootLabels.get(`${this.fen}:${moves[index]}`);
      move.textContent =
        this.position.ruleset === 'jieqi-v1'
          ? rootLabel
            ? this.notationStyle() === 'chinese'
              ? rootLabel.chineseNotation
              : rootLabel.notation
            : '…'
          : resolvedNotations[index];
      if (this.position.ruleset === 'jieqi-v1') move.title = i18n.site.jieqiCandidateMoveHelp;
      elements.push(move);
      if (positions?.[index]) beforeFen = positions[index].state.fen;
    }
    return elements;
  }

  private showPreview(fen: string, move: string): void {
    if (!this.previewEnabled || isMobileAnalysisLayout()) return;
    this.hidePreview();
    const board = document.createElement('div');
    board.className = 'pv-board';
    const boardFrame = document.createElement('div');
    boardFrame.className = 'pv-board-square';
    const groundElement = document.createElement('div');
    groundElement.className = 'cg-wrap is2d xiangqi9x10';
    boardFrame.append(groundElement);
    board.append(boardFrame);
    const lines = this.elements.engineLines;
    board.popover = 'manual';
    if (!positionPreview(lines, board)) return;
    lines.append(board);
    board.showPopover?.();
    const ground = createXiangqiBoard(
      groundElement,
      xiangqiPosition(fen, move),
      boardPresentation('preview', this.orientation() === 'red' ? 'red' : 'black'),
    );
    const events = new window.AbortController();
    const position = () => {
      if (!positionPreview(lines, board)) this.hidePreview();
    };
    window.addEventListener('resize', position, { signal: events.signal });
    window.addEventListener('scroll', position, { capture: true, signal: events.signal });
    this.dismissPreview = () => {
      events.abort();
      ground.destroy();
      board.remove();
    };
  }

  private hidePreview(): void {
    this.dismissPreview?.();
    this.dismissPreview = undefined;
  }
}

function positionPreview(lines: HTMLElement, board: HTMLElement): boolean {
  const rect = lines.getBoundingClientRect();
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  if (!lines.isConnected || rect.right <= 0 || rect.bottom <= 0 || rect.top >= vh || rect.left >= vw)
    return false;
  const width = Math.min(rect.width * 0.8, 240, Math.min(vw, vh) * 0.4);
  const height = (width * 10) / 9;
  const gap = 4;
  const rtl = window.getComputedStyle(lines).direction === 'rtl';
  let left = rtl ? rect.right - 34 - width : rect.left + 34;
  let top = rect.bottom + gap;
  if (top + height > vh - gap) {
    if (rect.top >= height + 2 * gap) top = rect.top - gap - height;
    else {
      // Expanded lines can leave no space above or below on shorter screens.
      // Use the outer margin before covering the analysis board.
      const outerSpace = rtl ? rect.left : vw - rect.right;
      const onLeft = outerSpace >= width + 2 * gap ? rtl : rect.left > vw - rect.right;
      left = onLeft ? rect.left - gap - width : rect.right + gap;
      top = rect.top;
    }
  }
  board.style.width = width + 'px';
  board.style.left = Math.max(gap, Math.min(left, vw - width - gap)) + 'px';
  board.style.top = Math.max(gap, Math.min(top, vh - height - gap)) + 'px';
  return true;
}

function isMobileAnalysisLayout(): boolean {
  return window.matchMedia('(max-width: 799px)').matches;
}

function pvMovePrefix(fen: string, index: number): string | undefined {
  const fields = fen.trim().split(/\s+/);
  const fullmove = Math.max(1, Number.parseInt(fields[5] || '1', 10) || 1);
  if (fields[1] === 'w') return `${fullmove}.`;
  return index === 0 ? `${fullmove}...` : undefined;
}
