import { licon } from '../licon';
import {
  extractInlineTitles,
  formatEvaluation,
  formatMoveNotation,
  formatMovePrefix,
  moveTurnMeta,
  parseMoveComment,
  type XiangqiNotationStyle,
} from '../notation';
import { enrichText } from '../richText';
import type { XiangqiTreeNode } from '../tree/native';
import { mainlineFirst } from '../tree/ops';
import type { Glyph, TreeComment } from '../tree/types';
import { horizontalMoveListScrollPosition } from '../view/horizontalMoveList';
import { renderPlayerColumnTree, type PlayerColumn } from './playerColumnTree';
import { startVariationDrag } from './variationDrag';

/** Presentation and tree editing do not depend on two-player rules or FEN. */
export interface MoveTreeNode {
  state?: XiangqiTreeNode['state'];
  id: string;
  path: string;
  ply: number;
  uci?: string;
  notation?: string;
  chineseNotation?: string;
  children: MoveTreeNode[];
  comments?: TreeComment[];
  glyphs?: Glyph[];
  eval?: { cp?: number; mate?: number };
  ceval?: { cp?: number; mate?: number };
  collapsed?: boolean;
  forceVariation?: boolean;
}

export interface MoveTree<N extends MoveTreeNode> {
  root: N;
  nodeAtPath(path: string): N;
  parentNode(path: string): N;
  pathExists(path: string): boolean;
  pathIsMainline(path: string): boolean;
  pathIsForcedVariation(path: string): boolean;
  promoteAt(path: string, mainline: boolean): void;
  forceVariationAt(path: string, force: boolean): void;
  deleteNodeAt(path: string): void;
}

export interface MoveIndicator {
  kind: 'comment' | 'hint' | 'variation';
  svg: string;
  title: string;
  ariaLabel: string;
  onClick?: () => void;
}

export interface MoveInlineTitle {
  text: string;
  onEdit?: () => void;
  onDelete?: () => void;
}

export type MoveTreePreset = 'interactive' | 'readonly';

export interface MoveTreeViewOptions<N extends MoveTreeNode = XiangqiTreeNode> {
  element: HTMLElement;
  verticalScrollContainer?: HTMLElement;
  tree: () => MoveTree<N>;
  activePath: () => string;
  navigate: (path: string) => void;
  preset?: MoveTreePreset;
  setActivePath?: (path: string) => void;
  commit?: () => void;
  notationLayout?: () => 'two-column' | 'compact';
  moveMeta?: (node: N) => { mover: string; number: number };
  notation?: (node: N) => string;
  notationElement?: (node: N) => HTMLElement;
  moveTitle?: (node: N) => string;
  playerColumns?: readonly PlayerColumn[];
  isEvent?: (node: N) => boolean;
  branchLabel?: (number: number, player: string) => string;
  continuationLabel?: (mainline: boolean) => string;
  notationStyle?: () => XiangqiNotationStyle;
  emptyText?: string;
  children?: (node: N) => N[];
  conceal?: (node: N, isMainline: boolean) => false | 'hide' | 'conceal' | null;
  comments?: (node: N) => TreeComment[];
  inlineTitles?: (node: N) => MoveInlineTitle[];
  moveIndicators?: (node: N) => MoveIndicator[];
  hideMoveDisclosure?: boolean;
  glyphs?: (node: N) => Glyph[];
  evaluation?: (node: N) => { cp?: number; mate?: number } | undefined;
  latestMove?: (node: N) => boolean;
  moveClasses?: (node: N) => Record<string, boolean>;
  reorderSibling?: (path: string, target: string) => void;
  canReorder?: () => boolean;
  contextMenu?: (path: string, x: number, y: number) => void;
  toggleCollapsed?: (node: N) => void;
}

export class MoveTreeView<N extends MoveTreeNode = XiangqiTreeNode> {
  private menu?: HTMLElement;
  private readonly escapeListener = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
    }
  };
  private dragging?: N;
  private readonly horizontalButtons = new WeakMap<Element, { node: N; content: string }>();
  private closeListener?: (event: PointerEvent) => void;

  constructor(private readonly opts: MoveTreeViewOptions<N>) {}

  private get isReadOnly(): boolean {
    return this.opts.preset === 'readonly';
  }

  private get hideDisclosure(): boolean {
    return this.opts.hideMoveDisclosure ?? this.isReadOnly;
  }

  private layout(): 'two-column' | 'compact' {
    return this.opts.notationLayout?.() ?? 'two-column';
  }

  render({ scrollToActive = true }: { scrollToActive?: boolean } = {}): void {
    if (this.dragging) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const focusPath =
      previousFocus && this.opts.element.contains(previousFocus)
        ? previousFocus.dataset.indicatorPath
        : undefined;
    this.renderMoves(scrollToActive);
    if (focusPath !== undefined && document.activeElement === document.body) {
      const buttons = Array.from(this.opts.element.querySelectorAll('button'));
      const target =
        buttons.find(
          button =>
            button.dataset.indicatorPath === focusPath && button.dataset.kind === previousFocus!.dataset.kind,
        ) ?? buttons.find(button => button.dataset.path === focusPath);
      target?.focus({ preventScroll: true });
    }
  }

  private renderMoves(scrollToActive: boolean): void {
    const layout = this.layout();
    this.opts.element.classList.toggle(
      'two-column-notation',
      !this.opts.playerColumns && layout === 'two-column',
    );
    const children = this.children(this.opts.tree().root);
    if (!children.length) {
      const empty = document.createElement('span');
      empty.className = 'xiangqi-analysis__empty';
      empty.textContent = this.opts.emptyText ?? i18n.site.moveTreeStartAnalysis;
      this.opts.element.replaceChildren(
        this.inlineTitleBlock(this.opts.tree().root),
        this.commentBlock(this.opts.tree().root),
        empty,
      );
      return;
    }

    if (this.opts.playerColumns) {
      this.opts.element.classList.add('xiangqi-analysis__moves--columns');
      this.opts.element.replaceChildren(
        renderPlayerColumnTree(this.opts.tree().root, {
          columns: this.opts.playerColumns,
          beforeMove: node => this.positionMarker(node),
          children: node => this.children(node),
          move: node => this.moveElement(node, false),
          comments: node => {
            const annotations = document.createDocumentFragment();
            annotations.append(this.inlineTitleBlock(node), this.commentBlock(node));
            return annotations;
          },
          meta: node => this.moveMeta(node),
          event: node => this.opts.isEvent?.(node) ?? false,
          collapsed: node => !!this.opts.tree().parentNode(node.path).collapsed,
          branchLabel: this.opts.branchLabel ?? ((number, player) => `${number}. ${player}`),
          continuationLabel: this.opts.continuationLabel,
        }),
      );
      if (scrollToActive) this.scrollToActive();
      return;
    }

    if (isMobileMoveTreeLayout() && !this.opts.latestMove) {
      this.renderHorizontalMoves(scrollToActive);
      return;
    }

    const fragment = document.createDocumentFragment();
    fragment.append(this.inlineTitleBlock(this.opts.tree().root), this.commentBlock(this.opts.tree().root));
    this.renderBranches(this.opts.tree().root, children, fragment, 0, true);
    this.opts.element.replaceChildren(fragment);
    if (scrollToActive) this.scrollToActive();
  }

  scrollToActive(): void {
    const element = this.opts.element;
    const active = element.querySelector<HTMLElement>('.active');
    if (!active) return;
    if (isMobileMoveTreeLayout() && !this.opts.playerColumns && !this.opts.latestMove) {
      element.scrollLeft = horizontalMoveListScrollPosition(element, active);
    } else {
      const scroller = this.opts.verticalScrollContainer ?? element;
      const bounds = scroller.getBoundingClientRect();
      const selected = active.getBoundingClientRect();
      // Scroll only the move list; revealing a move must not move the page itself.
      const headerHeight = this.opts.playerColumns
        ? (element.querySelector('.analysis-column-tree__header')?.getBoundingClientRect().height ?? 0)
        : 0;
      const top = bounds.top + scroller.clientTop + headerHeight;
      const bottom = bounds.bottom - (parseFloat(window.getComputedStyle(scroller).borderBottomWidth) || 0);
      if (selected.top < top) scroller.scrollTop -= Math.ceil(top - selected.top);
      else if (selected.bottom > bottom) scroller.scrollTop += Math.ceil(selected.bottom - bottom);
    }
  }

  /**
   * Mobile uses the same single-row, horizontally scrollable interaction as
   * LiXiangQi TV. The shown line follows the selected variation, so navigating
   * a variation never silently jumps back to the main line.
   */
  private renderHorizontalMoves(scrollToActive: boolean): void {
    const container = this.opts.element;
    const list =
      container.querySelector<HTMLElement>(':scope > .xiangqi-analysis__horizontal-moves') ??
      document.createElement('div');
    const activePathParts = this.opts.activePath().split('/').filter(Boolean);
    let parent = this.opts.tree().root;
    let children = this.children(parent);
    let mainline = true;
    let depth = 0;

    while (children.length) {
      const node = children.find(candidate => candidate.id === activePathParts[depth]) ?? children[0];
      mainline &&= parent.children.find(child => !child.forceVariation) === node;
      const conceal = this.opts.conceal?.(node, mainline);
      if (conceal === 'hide') break;
      const previous = list.children.item(depth);
      const cell = this.moveElement(node, depth === 0, parent, conceal === 'conceal', previous);
      if (!previous) list.append(cell);
      else if (previous !== cell) previous.replaceWith(cell);
      parent = node;
      children = this.children(node);
      depth += 1;
    }
    while (list.childElementCount > depth) list.lastElementChild!.remove();
    if (!list.parentElement) {
      list.className = 'xiangqi-analysis__horizontal-moves';
      container.replaceChildren(list);
    }
    if (scrollToActive) this.scrollToActive();
  }

  closeMenu(): void {
    document.removeEventListener('keydown', this.escapeListener);
    if (this.closeListener) document.removeEventListener('pointerdown', this.closeListener);
    this.closeListener = undefined;
    this.menu?.remove();
    this.menu = undefined;
  }

  private children(node: N): N[] {
    return this.opts.children?.(node) ?? (node.children as N[]);
  }

  private renderBranches(
    parent: N,
    children: N[],
    container: DocumentFragment | HTMLElement,
    depth: number,
    isMainline: boolean,
  ): void {
    const [main, ...variations] = isMainline ? mainlineFirst(children) : children;
    if (!main) return;
    if (main.forceVariation && isMainline) {
      children.forEach(child => container.append(this.renderBranch(child, depth + 1, false, parent)));
      return;
    }
    container.append(this.renderBranch(main, depth, isMainline, parent, variations));
  }

  private renderBranch(
    first: N,
    depth: number,
    isMainline: boolean,
    parent: N,
    firstSiblings: N[] = [],
  ): HTMLElement {
    const branch = document.createElement('div');
    branch.className = 'xiangqi-analysis__branch';
    branch.dataset.branchPath = first.path;
    branch.classList.toggle('mainline', isMainline);
    branch.style.setProperty('--variation-depth', String(depth));

    if (isMainline && this.layout() === 'two-column') {
      this.renderTwoColumnMainline(branch, first, depth, parent, firstSiblings);
      return branch;
    }

    let node: N | undefined = first;
    let siblings = firstSiblings;
    let firstInLine = true;
    while (node) {
      const conceal = this.opts.conceal?.(node, isMainline);
      if (conceal === 'hide') break;
      branch.append(this.inlineTitleBlock(node));
      const marker = this.positionMarker(node);
      if (marker) branch.append(marker);
      branch.append(this.moveElement(node, firstInLine, parent, conceal === 'conceal'));
      const comment = this.commentBlock(node);
      const hasComment = comment.childNodes.length > 0;
      branch.append(comment);
      const expanded = siblings.length > 0 && !parent.collapsed;
      if (expanded)
        siblings.forEach(sibling => branch.append(this.renderBranch(sibling, depth + 1, false, parent)));
      const next: N[] = mainlineFirst(this.children(node));
      parent = node;
      if (next[0]?.forceVariation) {
        if (!node.collapsed)
          next.forEach(child => branch.append(this.renderBranch(child, depth + 1, false, parent)));
        break;
      }
      siblings = next.slice(1);
      node = next[0];
      firstInLine = expanded || hasComment;
    }
    return branch;
  }

  private moveRow(turn: number, parityClass: string): HTMLElement {
    const row = document.createElement('div');
    row.className = `xiangqi-analysis__move-row ${parityClass}`;
    const number = document.createElement('span');
    number.className = 'move-row-number';
    number.textContent = `${turn}.`;
    row.append(number);
    return row;
  }

  private moveEllipsis(color: 'red' | 'black'): HTMLElement {
    const mark = document.createElement('span');
    mark.className = `move-row-ellipsis ${color}-move`;
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = '...';
    return mark;
  }

  private renderTwoColumnMainline(
    branch: HTMLElement,
    first: N,
    depth: number,
    parent: N,
    firstSiblings: N[],
  ): void {
    let node: N | undefined = first;
    let siblings = firstSiblings;
    let row: HTMLElement | undefined;
    let rowNumber: number | undefined;

    while (node) {
      const conceal = this.opts.conceal?.(node, true);
      if (conceal === 'hide') break;
      const move = this.moveMeta(node);
      const parityClass = move.number % 2 === 0 ? 'move-parity-even' : 'move-parity-odd';
      const titleBlock = this.inlineTitleBlock(node);
      const expanded = siblings.length > 0 && !parent.collapsed;
      const marker = this.positionMarker(node);
      if (titleBlock.childNodes.length || marker) {
        if (row && rowNumber === move.number && move.mover === 'black')
          row.append(this.moveEllipsis('black'));
        branch.append(titleBlock);
        if (marker) branch.append(marker);
        row = undefined;
      }
      if (!row || rowNumber !== move.number) {
        row = this.moveRow(move.number, parityClass);
        if (move.mover === 'black') row.append(this.moveEllipsis('red'));
        branch.append(row);
        rowNumber = move.number;
      }
      row.append(this.moveElement(node, false, parent, conceal === 'conceal'));
      const comment = this.commentBlock(node);
      const hasComment = comment.childNodes.length > 0;
      if (move.mover === 'red' && (expanded || hasComment)) {
        row.append(this.moveEllipsis('black'));
        row = undefined;
      }
      branch.append(comment);
      if (expanded) {
        for (const sibling of siblings) {
          const variation = this.renderBranch(sibling, depth + 1, false, parent);
          variation.classList.add(parityClass);
          branch.append(variation);
        }
      }
      const next: N[] = mainlineFirst(this.children(node));
      parent = node;
      if (next[0]?.forceVariation) {
        if (!node.collapsed)
          next.forEach(child => branch.append(this.renderBranch(child, depth + 1, false, parent)));
        break;
      }
      siblings = next.slice(1);
      node = next[0];
    }
  }

  private moveElement(
    node: N,
    firstInLine: boolean,
    parent = this.opts.tree().parentNode(node.path),
    concealed = this.opts.conceal?.(node, this.opts.tree().pathIsMainline(node.path)) === 'conceal',
    previous?: Element | null,
  ): HTMLElement {
    const indicators = this.opts.moveIndicators?.(node) ?? [];
    let disclosureTarget: N | undefined;
    if (!this.hideDisclosure) {
      if (this.children(node)[0]?.forceVariation) disclosureTarget = node;
      else if (parent.children.length > 1) {
        const siblings = this.children(parent);
        if (siblings.length > 1 && siblings[0]?.id === node.id) disclosureTarget = parent;
      }
    }
    const grouped = indicators.length > 0 || Boolean(disclosureTarget);
    const move = this.moveButton(node, parent, firstInLine, !grouped, concealed, previous);
    move.classList.toggle('latest-move-cell', !grouped && move.classList.contains('latest-move'));
    if (!grouped) return move;
    const group = document.createElement('span');
    group.className = `xiangqi-analysis__move-group ${this.moveMeta(node).mover}-move`;
    group.classList.toggle('latest-move-cell', move.classList.contains('latest-move'));
    group.classList.toggle('active', this.opts.activePath() === node.path);
    group.classList.toggle('conceal', concealed);
    for (const [name, enabled] of Object.entries(this.opts.moveClasses?.(node) ?? {}))
      group.classList.toggle(name, enabled);
    group.append(move);
    for (const indicator of indicators) {
      const badge = document.createElement(indicator.onClick ? 'button' : 'span');
      badge.className = `move-indicator move-indicator--${indicator.kind}`;
      badge.title = indicator.title;
      badge.setAttribute('aria-label', indicator.ariaLabel);
      badge.innerHTML = indicator.svg;
      if (indicator.onClick) {
        badge.setAttribute('type', 'button');
        badge.dataset.indicatorPath = node.path;
        badge.dataset.kind = indicator.kind;
        badge.addEventListener('click', indicator.onClick);
      }
      group.append(badge);
    }
    if (disclosureTarget) {
      const collapsed = Boolean(disclosureTarget.collapsed);
      const disclosure = document.createElement('button');
      disclosure.type = 'button';
      disclosure.className = 'move-indicator move-indicator--variation xiangqi-analysis__disclosure';
      disclosure.dataset.icon = collapsed ? licon.PlusButton : licon.MinusButton;
      disclosure.setAttribute('aria-expanded', String(!collapsed));
      const label = collapsed ? i18n.site.expandVariations : i18n.site.collapseVariations;
      disclosure.title = label;
      disclosure.setAttribute('aria-label', label);
      disclosure.addEventListener('click', () => {
        if (this.opts.toggleCollapsed) this.opts.toggleCollapsed(disclosureTarget);
        else {
          disclosureTarget.collapsed = !disclosureTarget.collapsed;
          this.opts.commit?.();
        }
      });
      group.append(disclosure);
    }
    const score = this.evalElement(this.evaluationText(node));
    if (score) group.append(score);
    group.addEventListener('click', event => {
      if ((event.target as HTMLElement | null)?.closest('button')) return;
      this.opts.navigate(node.path);
    });
    if (!this.isReadOnly) {
      group.addEventListener('contextmenu', event => {
        if ((event.target as HTMLElement | null)?.closest('button')) return;
        event.preventDefault();
        this.openMenu(node.path, event.clientX, event.clientY);
      });
    }
    return group;
  }

  private evaluationText(node: N): string | undefined {
    const evaluation = this.opts.evaluation ? this.opts.evaluation(node) : (node.ceval ?? node.eval);
    if (!evaluation || (evaluation.cp === undefined && evaluation.mate === undefined)) return;
    return formatEvaluation({ redCp: evaluation.cp, redMate: evaluation.mate });
  }

  private evalElement(text?: string): HTMLSpanElement | undefined {
    if (!text) return;
    const score = document.createElement('span');
    score.className = 'move-eval';
    score.textContent = text;
    return score;
  }

  private moveNotation(node: N): string {
    if (this.opts.notation) return this.opts.notation(node);
    return formatMoveNotation(
      node.notation ?? '',
      node.chineseNotation,
      this.opts.notationStyle?.() ?? 'english',
      node.state?.reveal,
    );
  }

  private moveButton(
    node: N,
    parent: N,
    firstInLine: boolean,
    includeEval: boolean,
    concealed: boolean,
    previous?: Element | null,
  ): HTMLButtonElement {
    const active = this.opts.activePath() === node.path;
    const meta = this.moveMeta(node);
    const number = formatMovePrefix(meta, firstInLine);
    const label = this.moveNotation(node);
    const latest = this.opts.latestMove?.(node) ?? false;
    const title = latest
      ? i18n.site.notebookLatestMove
      : (this.opts.moveTitle?.(node) ?? `${label} (${node.uci})`);
    const classes = this.opts.moveClasses?.(node);
    const glyphs = this.opts.glyphs?.(node) ?? node.glyphs ?? [];
    const evaluation = includeEval ? this.evaluationText(node) : undefined;
    const branch = node.children.length > 1;
    // Keep ordinary horizontal moves mounted as the cursor advances. Interactive
    // groups, draggable variations and custom markup own their own listeners.
    const reusable =
      previous !== undefined &&
      includeEval &&
      !this.opts.notationElement &&
      (this.isReadOnly || parent.children.length === 1);
    const content = reusable
      ? JSON.stringify([
          meta.mover,
          number,
          label,
          latest,
          title,
          classes,
          glyphs,
          evaluation,
          branch,
          concealed,
        ])
      : undefined;
    const cached = previous && this.horizontalButtons.get(previous);
    if (
      content &&
      cached?.node === node &&
      cached.content === content &&
      previous?.getAttribute('data-path') === node.path
    ) {
      const button = previous as HTMLButtonElement;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      return button;
    }
    const button = document.createElement('button');
    if (content) this.horizontalButtons.set(button, { node, content });
    button.type = 'button';
    button.className = 'xiangqi-analysis__move';
    button.classList.toggle('active', active);
    button.classList.toggle('branch-point', branch);
    button.classList.add(`${meta.mover}-move`);
    button.classList.toggle('conceal', concealed);
    for (const [name, enabled] of Object.entries(classes ?? {})) button.classList.toggle(name, enabled);
    button.dataset.path = node.path;
    button.classList.toggle('latest-move', latest);
    button.title = title;
    button.setAttribute('aria-label', title);
    if (active) button.setAttribute('aria-current', 'step');

    const prefix = document.createElement('span');
    prefix.className = 'move-number';
    prefix.textContent = number;
    const notation = document.createElement('span');
    notation.className = 'move-notation';
    if (this.opts.notationElement) notation.append(this.opts.notationElement(node));
    else notation.textContent = label;
    button.append(prefix, notation);

    for (const glyph of glyphs) {
      const annotation = document.createElement('span');
      annotation.className = 'move-glyph';
      annotation.textContent = glyph.symbol;
      annotation.title = glyph.name;
      button.append(annotation);
    }

    if (includeEval) {
      const score = this.evalElement(evaluation);
      if (score) button.append(score);
    }

    let longPress: number | undefined;
    let openedByPress = false;
    button.addEventListener('click', event => {
      if (openedByPress) {
        openedByPress = false;
        event.preventDefault();
        return;
      }
      this.opts.navigate(node.path);
    });
    if (this.isReadOnly) return button;
    const tree = this.opts.tree();
    const main = parent.children.find(child => !child.forceVariation);
    const variations =
      parent.children.length > 1 && this.opts.reorderSibling && this.opts.canReorder?.()
        ? this.children(parent).filter(child => child !== main)
        : [];
    if (variations.length > 1 && variations.includes(node)) {
      button.draggable = true;
      button.addEventListener('dragstart', event => {
        this.dragging = node;
        event.dataTransfer!.effectAllowed = 'move';
        event.dataTransfer!.setData('text/plain', node.notation ?? node.path);
        startVariationDrag(
          this.opts.element,
          button,
          variations.map(n => n.path),
          target => {
            this.dragging = undefined;
            if (target && this.opts.tree() === tree && this.opts.canReorder?.())
              this.opts.reorderSibling!(node.path, target);
            this.render({ scrollToActive: false });
          },
        );
      });
    }

    button.addEventListener('contextmenu', event => {
      event.preventDefault();
      this.openMenu(node.path, event.clientX, event.clientY);
    });
    button.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse') return;
      longPress = window.setTimeout(() => {
        openedByPress = true;
        const rect = button.getBoundingClientRect();
        this.openMenu(node.path, rect.left + rect.width / 2, rect.top + rect.height / 2);
      }, 550);
    });
    for (const eventName of ['pointerup', 'pointercancel', 'pointerleave'] as const)
      button.addEventListener(eventName, () => window.clearTimeout(longPress));
    return button;
  }

  private resolveInlineTitles(node: N): MoveInlineTitle[] {
    if (this.opts.inlineTitles) return this.opts.inlineTitles(node);
    const comments = this.opts.comments ? this.opts.comments(node) : node.comments;
    return extractInlineTitles(comments).map(({ title }) => ({ text: title }));
  }

  private positionMarker(node: N) {
    return this.opts.latestMove?.(node)
      ? this.inlineTitleBlock(node, [{ text: i18n.site.notebookLatestPosition }])
      : undefined;
  }

  private inlineTitleBlock(node: N, titles = this.resolveInlineTitles(node)): HTMLElement | DocumentFragment {
    if (!titles.length) return document.createDocumentFragment();
    const wrapper = document.createElement('div');
    wrapper.className = 'xiangqi-analysis__inline-titles';
    wrapper.classList.toggle(
      'conceal',
      this.opts.conceal?.(node, this.opts.tree().pathIsMainline(node.path)) === 'conceal',
    );
    for (const entry of titles) {
      const item = document.createElement('div');
      item.className = 'xiangqi-analysis__inline-title';
      const label = document.createElement('span');
      label.className = 'xiangqi-analysis__inline-title-text';
      label.textContent = entry.text;
      item.append(label);
      item.addEventListener('click', () => this.opts.navigate(node.path));
      if (!this.isReadOnly && entry.onEdit) {
        item.addEventListener('dblclick', event => {
          event.stopPropagation();
          entry.onEdit?.();
        });
      }
      if (!this.isReadOnly && (entry.onEdit || entry.onDelete)) {
        const actions = document.createElement('span');
        actions.className = 'xiangqi-analysis__inline-title-actions';
        if (entry.onEdit) {
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.className = 'xiangqi-analysis__inline-title-action xiangqi-analysis__inline-title-edit';
          edit.dataset.icon = licon.Pencil;
          edit.title = i18n.site.edit;
          edit.setAttribute('aria-label', i18n.site.edit);
          edit.addEventListener('click', event => {
            event.stopPropagation();
            this.opts.navigate(node.path);
            entry.onEdit?.();
          });
          actions.append(edit);
        }
        if (entry.onDelete) {
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'xiangqi-analysis__inline-title-action xiangqi-analysis__inline-title-delete';
          del.dataset.icon = licon.Trash;
          del.title = i18n.site.delete;
          del.setAttribute('aria-label', i18n.site.delete);
          del.addEventListener('click', event => {
            event.stopPropagation();
            entry.onDelete?.();
          });
          actions.append(del);
        }
        item.append(actions);
      }
      wrapper.append(item);
    }
    return wrapper;
  }

  private commentBlock(node: N): HTMLElement | DocumentFragment {
    const comments = this.opts.comments ? this.opts.comments(node) : node.comments;
    if (!comments?.length) return document.createDocumentFragment();
    const visibleEntries = comments
      .map(comment => ({ comment, body: parseMoveComment(comment.text).body }))
      .filter(entry => entry.body.trim().length > 0);
    if (!visibleEntries.length) return document.createDocumentFragment();

    const wrapper = document.createElement('div');
    wrapper.className = 'xiangqi-analysis__comments';
    wrapper.classList.toggle(
      'conceal',
      this.opts.conceal?.(node, this.opts.tree().pathIsMainline(node.path)) === 'conceal',
    );
    for (const { comment, body } of visibleEntries) {
      const entry = document.createElement('p');
      const author = comment.author ?? (comment.by && 'name' in comment.by ? comment.by.name : undefined);
      if (comment.source || author) {
        const attribution = document.createElement('strong');
        attribution.textContent = [comment.source, author].filter(Boolean).join(' · ');
        entry.append(attribution, document.createTextNode(' '));
      }
      const text = document.createElement('span');
      text.innerHTML = enrichText(body);
      entry.append(text);
      wrapper.append(entry);
    }
    return wrapper;
  }

  private openMenu(path: string, x: number, y: number): void {
    this.closeMenu();
    if (this.opts.contextMenu) return this.opts.contextMenu(path, x, y);
    const tree = this.opts.tree();
    const node = tree.pathExists(path) ? tree.nodeAtPath(path) : undefined;
    if (!node?.path) return;
    const moveNode = node;
    this.menu = document.createElement('div');
    this.menu.className = 'xiangqi-tree-menu';
    this.menu.style.left = `${Math.min(x, window.innerWidth - 220)}px`;
    this.menu.style.top = `${Math.min(y, window.innerHeight - 220)}px`;
    const title = document.createElement('strong');
    title.textContent = `${this.moveNotation(moveNode)} (${moveNode.uci})`;
    this.menu.append(title);

    const onMainline = tree.pathIsMainline(path) && !tree.pathIsForcedVariation(path);
    const action = (label: string, apply: () => void): void => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => {
        apply();
        this.closeMenu();
        this.opts.commit?.();
      });
      this.menu?.append(button);
    };
    if (!onMainline) action('Promote variation', () => tree.promoteAt(path, false));
    if (!onMainline) action(i18n.site.moveTreeMakeMainline, () => tree.promoteAt(path, true));
    if (onMainline) action(i18n.site.moveTreeConvertToVariation, () => tree.forceVariationAt(path, true));
    if (moveNode.children.length > 1)
      action(moveNode.collapsed ? 'Expand variations' : 'Collapse variations', () => {
        moveNode.collapsed = !moveNode.collapsed;
      });
    const countNodes = (n: MoveTreeNode): number =>
      1 + n.children.reduce((sum, child) => sum + countNodes(child), 0);
    const count = countNodes(moveNode);
    action(`Delete ${count} move${count === 1 ? '' : 's'} from here`, () => {
      const fallback = tree.parentNode(path).path;
      const activePath = this.opts.activePath();
      tree.deleteNodeAt(path);
      if (activePath === path || activePath.startsWith(path + '/')) this.opts.setActivePath?.(fallback);
    });
    document.body.append(this.menu);
    document.addEventListener('keydown', this.escapeListener);
    this.closeListener = event => {
      if (!this.menu?.contains(event.target as Node)) this.closeMenu();
    };
    window.setTimeout(() => {
      if (this.closeListener) document.addEventListener('pointerdown', this.closeListener);
    });
  }

  private moveMeta(node: N): { mover: string; number: number } {
    if (this.opts.moveMeta) return this.opts.moveMeta(node);
    const { state } = node;
    if (!state) throw new Error('Move tree adapter must provide move metadata');
    return moveTurnMeta(state);
  }
}

function isMobileMoveTreeLayout(): boolean {
  return window.matchMedia?.('(max-width: 799px)').matches ?? false;
}
