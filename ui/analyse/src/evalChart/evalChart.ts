import { currentColorScheme } from 'lib/device';
import { pubsub } from 'lib/pubsub';
import type { TreeNodeBase, TreePath } from 'lib/tree/types';

import {
  EVAL_CHART_Y_MAX,
  branchColor,
  buildSmoothCurvePath,
  extractEvalBranches,
  findCursorIntersections,
  resolveDotOffsets,
  type EvalBranch,
  type EvalChartDisplayMode,
  type EvalGraphData,
  type EvalNotationStyle,
  type EvalPoint,
} from './evalBranches';

const SVG_NS = 'http://www.w3.org/2000/svg';

function isLightTheme(): boolean {
  return (
    currentColorScheme() === 'light' ||
    document.documentElement.classList.contains('light') ||
    document.documentElement.classList.contains('wood')
  );
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export interface EvalChartState {
  root: TreeNodeBase;
  currentPly: number;
  activePath: TreePath;
  displayMode: EvalChartDisplayMode;
  notationStyle: EvalNotationStyle;
  labels: {
    mainLine: string;
    variation: (n: number) => string;
    clickToJump: string;
    currentMove: string;
  };
}

interface HoveredTarget {
  x: number;
  y: number;
  color: string;
  moveLabel: string;
  evalLabel: string;
  branchLabel: string;
  path: TreePath;
  isActive: boolean;
  fromCursorDot: boolean;
}

let chartUidCounter = 0;

/**
 * Interactive, multi-branch SVG evaluation chart for the canonical Analysis/Study workspace.
 * Renders colored branch curves, a vertical red cursor with glowing hoverable/clickable
 * intersection dots for every variant at the current ply, and smart clamped tooltips.
 */
export class EvalChart {
  private readonly uid = ++chartUidCounter;
  private readonly svg: SVGSVGElement;
  private readonly tooltip: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;
  private state: EvalChartState;
  private width = 0;
  private height = 0;
  private graphData?: EvalGraphData;
  private hoveredCursorPath?: TreePath;
  private hoveredPlot?: HoveredTarget;
  private previewGroup?: SVGGElement;
  private disposed = false;

  constructor(
    private readonly container: HTMLElement,
    initialState: EvalChartState,
    private readonly onJump: (path: TreePath) => void,
  ) {
    this.state = initialState;

    this.svg = svgEl('svg', {
      class: 'study-eval-svg',
      role: 'img',
      'aria-label': i18n.site.analysisEvaluationGraph,
    });
    this.tooltip = document.createElement('div');
    this.tooltip.className = 'study-eval-tooltip';
    this.tooltip.hidden = true;

    this.container.append(this.svg, this.tooltip);

    this.svg.addEventListener('pointermove', this.onSvgPointerMove);
    this.svg.addEventListener('pointerleave', this.onSvgPointerLeave);
    this.svg.addEventListener('click', this.onSvgClick);

    this.resizeObserver = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const w = Math.max(0, Math.round(rect.width));
      const h = Math.max(0, Math.round(rect.height));
      if (w !== this.width || h !== this.height) {
        this.width = w;
        this.height = h;
        this.render();
      }
    });
    this.resizeObserver.observe(this.container);

    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(0, Math.round(rect.width));
    this.height = Math.max(0, Math.round(rect.height));

    pubsub.on('ply', this.onPubsubPly);
    this.render();
  }

  update(nextState: EvalChartState): void {
    if (this.disposed) return;
    this.state = nextState;
    this.render();
  }

  destroy(): void {
    this.disposed = true;
    pubsub.off('ply', this.onPubsubPly);
    this.resizeObserver.disconnect();
    this.svg.removeEventListener('pointermove', this.onSvgPointerMove);
    this.svg.removeEventListener('pointerleave', this.onSvgPointerLeave);
    this.svg.removeEventListener('click', this.onSvgClick);
    this.svg.remove();
    this.tooltip.remove();
  }

  private readonly onPubsubPly = (ply: number) => {
    if (this.disposed || ply === this.state.currentPly) return;
    this.state = { ...this.state, currentPly: ply };
    this.hoveredCursorPath = undefined;
    this.hoveredPlot = undefined;
    this.hideTooltip();
    this.render();
  };

  private get pad(): { left: number; right: number; top: number; bottom: number } {
    return { left: 10, right: 12, top: 10, bottom: 10 };
  }

  private xForPly(ply: number, data: EvalGraphData): number {
    const { left, right } = this.pad;
    const plotW = Math.max(1, this.width - left - right);
    const span = Math.max(1, data.maxPly - data.minPly);
    return left + ((ply - data.minPly) / span) * plotW;
  }

  private yForValue(value: number): number {
    const { top, bottom } = this.pad;
    const plotH = Math.max(1, this.height - top - bottom);
    const clamped = Math.max(-EVAL_CHART_Y_MAX, Math.min(EVAL_CHART_Y_MAX, value));
    const norm = (EVAL_CHART_Y_MAX - clamped) / (2 * EVAL_CHART_Y_MAX);
    return top + norm * plotH;
  }

  private render(): void {
    if (this.disposed) return;
    const w = this.width;
    const h = this.height;
    if (w < 20 || h < 20) return;

    const lightTheme = isLightTheme();
    const data = extractEvalBranches(
      this.state.root,
      this.state.displayMode,
      this.state.notationStyle,
      this.state.labels,
      this.state.activePath,
    );
    this.graphData = data;

    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    this.svg.setAttribute('width', String(w));
    this.svg.setAttribute('height', String(h));

    const frag = document.createDocumentFragment();
    const { left, right, top, bottom } = this.pad;
    const yZero = this.yForValue(0);

    // 1. Defs: gradients, clip paths, and glow filter
    const defs = svgEl('defs');

    const redGradId = `study-eval-red-${this.uid}`;
    const redGrad = svgEl('linearGradient', { id: redGradId, x1: '0', y1: '0', x2: '0', y2: '1' });
    redGrad.append(
      svgEl('stop', {
        offset: '0%',
        'stop-color': lightTheme ? '#c9332b' : '#ef4444',
        'stop-opacity': lightTheme ? '0.32' : '0.34',
      }),
      svgEl('stop', {
        offset: '100%',
        'stop-color': lightTheme ? '#c9332b' : '#ef4444',
        'stop-opacity': '0.03',
      }),
    );
    defs.append(redGrad);

    const blackGradId = `study-eval-black-${this.uid}`;
    const blackGrad = svgEl('linearGradient', { id: blackGradId, x1: '0', y1: '0', x2: '0', y2: '1' });
    blackGrad.append(
      svgEl('stop', {
        offset: '0%',
        'stop-color': lightTheme ? '#1f2937' : '#09090b',
        'stop-opacity': lightTheme ? '0.05' : '0.14',
      }),
      svgEl('stop', {
        offset: '100%',
        'stop-color': lightTheme ? '#111827' : '#000000',
        'stop-opacity': lightTheme ? '0.26' : '0.52',
      }),
    );
    defs.append(blackGrad);

    const aboveClipId = `study-eval-above-${this.uid}`;
    const aboveClip = svgEl('clipPath', { id: aboveClipId });
    aboveClip.append(svgEl('rect', { x: 0, y: 0, width: w, height: Math.max(0, yZero) }));
    defs.append(aboveClip);

    const belowClipId = `study-eval-below-${this.uid}`;
    const belowClip = svgEl('clipPath', { id: belowClipId });
    belowClip.append(svgEl('rect', { x: 0, y: yZero, width: w, height: Math.max(0, h - yZero) }));
    defs.append(belowClip);

    const glowFilterId = `study-eval-glow-${this.uid}`;
    const glowFilter = svgEl('filter', {
      id: glowFilterId,
      x: '-80%',
      y: '-80%',
      width: '260%',
      height: '260%',
    });
    glowFilter.append(
      svgEl('feGaussianBlur', { stdDeviation: '3.2', result: 'blur' }),
      (() => {
        const merge = svgEl('feMerge');
        merge.append(svgEl('feMergeNode', { in: 'blur' }), svgEl('feMergeNode', { in: 'SourceGraphic' }));
        return merge;
      })(),
    );
    defs.append(glowFilter);

    frag.append(defs);

    // 2. Subtle horizontal reference guides + 0.0 balance baseline
    const gridGroup = svgEl('g', { class: 'study-eval-grid' });
    for (const guideVal of [0.5, -0.5]) {
      const gy = this.yForValue(guideVal);
      gridGroup.append(
        svgEl('line', {
          x1: left,
          x2: w - right,
          y1: gy,
          y2: gy,
          class: 'study-eval-grid__guide',
        }),
      );
    }
    gridGroup.append(
      svgEl('line', {
        x1: left,
        x2: w - right,
        y1: yZero,
        y2: yZero,
        class: 'study-eval-grid__zero',
      }),
    );
    frag.append(gridGroup);

    // 3. Primary line Red/Black advantage area fill
    const areaBranch = this.state.displayMode === 'currentLine' ? data.branches[0] : data.mainlineBranch;
    if (areaBranch && areaBranch.points.length >= 2) {
      const coords = this.branchCoords(areaBranch, data);
      const curveD = buildSmoothCurvePath(coords);
      const firstX = coords[0].x.toFixed(2);
      const lastX = coords[coords.length - 1].x.toFixed(2);
      const areaD = `${curveD} L ${lastX} ${yZero.toFixed(2)} L ${firstX} ${yZero.toFixed(2)} Z`;

      const areaGroup = svgEl('g', { class: 'study-eval-area' });
      areaGroup.append(
        svgEl('path', { d: areaD, fill: `url(#${redGradId})`, 'clip-path': `url(#${aboveClipId})` }),
        svgEl('path', { d: areaD, fill: `url(#${blackGradId})`, 'clip-path': `url(#${belowClipId})` }),
      );
      frag.append(areaGroup);
    }

    // 4. Branch curves (inactive variations -> mainline -> active branch on top)
    const activeBranchId = this.findActiveBranchId(data.branches, this.state.activePath);
    const orderedBranches = [...data.branches].sort((a, b) => {
      const aActive = a.id === activeBranchId ? 2 : a.isMainline ? 1 : 0;
      const bActive = b.id === activeBranchId ? 2 : b.isMainline ? 1 : 0;
      return aActive - bActive;
    });

    const curvesGroup = svgEl('g', { class: 'study-eval-curves' });
    const forksGroup = svgEl('g', { class: 'study-eval-forks' });

    for (const branch of orderedBranches) {
      const coords = this.branchCoords(branch, data);
      if (coords.length === 0) continue;
      const color = branchColor(branch.colorIndex, lightTheme);
      const isActive = branch.id === activeBranchId;
      const strokeWidth = isActive ? 2.4 : branch.isMainline ? 2.1 : 1.75;

      if (coords.length >= 2) {
        curvesGroup.append(
          svgEl('path', {
            d: buildSmoothCurvePath(coords),
            fill: 'none',
            stroke: color,
            'stroke-width': strokeWidth,
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            opacity: isActive ? 1 : branch.isMainline ? 0.92 : 0.82,
            class: isActive ? 'study-eval-curve is-active' : 'study-eval-curve',
          }),
        );
      } else {
        // Single-point branch without a parent anchor: show a crisp node marker
        curvesGroup.append(
          svgEl('circle', {
            cx: coords[0].x,
            cy: coords[0].y,
            r: 3,
            fill: color,
            opacity: 0.9,
          }),
        );
      }

      // Subtle fork junction ring where a variation splits from its parent
      if (!branch.isMainline && branch.forkAnchor) {
        const fx = this.xForPly(branch.forkAnchor.ply, data);
        const fy = this.yForValue(branch.forkAnchor.value);
        forksGroup.append(
          svgEl('circle', {
            cx: fx,
            cy: fy,
            r: 2.6,
            fill: color,
            class: 'study-eval-fork-ring',
          }),
        );
      }
    }
    frag.append(curvesGroup, forksGroup);

    // 5. Hover preview layer (populated dynamically on pointermove over curves)
    this.previewGroup = svgEl('g', { class: 'study-eval-preview' });
    frag.append(this.previewGroup);

    // 6. Vertical red eval cursor line + interactive branch intersection dots
    const cursorPly = this.state.currentPly;
    if (cursorPly >= data.minPly && cursorPly <= data.maxPly) {
      const cursorX = this.xForPly(cursorPly, data);
      const intersections = findCursorIntersections(data.branches, cursorPly, this.state.activePath);
      const hasCurrentEval = intersections.some(d => d.isActive);

      const cursorGroup = svgEl('g', { class: 'study-eval-cursor' });
      // Soft vertical red glow behind the cursor line
      cursorGroup.append(
        svgEl('line', {
          x1: cursorX,
          x2: cursorX,
          y1: top - 4,
          y2: h - bottom + 4,
          class: 'study-eval-cursor__glow',
        }),
        svgEl('line', {
          x1: cursorX,
          x2: cursorX,
          y1: top - 4,
          y2: h - bottom + 4,
          class: hasCurrentEval ? 'study-eval-cursor__line' : 'study-eval-cursor__line is-dashed',
        }),
      );
      frag.append(cursorGroup);

      // Intersection dots on the vertical cursor
      if (intersections.length > 0) {
        const dotsLayer = svgEl('g', { class: 'study-eval-dots' });
        const ys = intersections.map(dot => this.yForValue(dot.value));
        const xOffsets = resolveDotOffsets(ys);

        intersections.forEach((dot, idx) => {
          const cy = ys[idx];
          const dx = xOffsets[idx];
          const cx = Math.max(left + 4, Math.min(w - right - 4, cursorX + dx));
          const color = branchColor(dot.colorIndex, lightTheme);
          const isHovered = this.hoveredCursorPath === dot.path;

          const g = svgEl('g', {
            class: `study-eval-dot${dot.isActive ? ' is-active' : ''}${isHovered ? ' is-hovered' : ''}`,
            'data-path': dot.path,
            role: 'button',
            tabindex: '0',
            'aria-label': `${dot.moveLabel} (${dot.evalLabel})`,
          });
          g.style.setProperty('--dot-color', color);

          // Connecting tick when dots are slightly staggered due to identical/close evals
          if (Math.abs(cx - cursorX) > 1) {
            g.append(
              svgEl('line', {
                x1: cursorX,
                x2: cx,
                y1: cy,
                y2: cy,
                stroke: color,
                'stroke-width': 1.2,
                opacity: 0.65,
                class: 'study-eval-dot__stem',
              }),
            );
          }

          // Luminous outer halo (blooms brightly on hover)
          const halo = svgEl('circle', {
            cx,
            cy,
            r: isHovered ? 13 : dot.isActive ? 9 : 7.5,
            fill: color,
            class: 'study-eval-dot__halo',
          });

          // Core colored dot with crisp contrasting ring
          const core = svgEl('circle', {
            cx,
            cy,
            r: isHovered ? 7.2 : dot.isActive ? 5.6 : 4.6,
            fill: color,
            class: 'study-eval-dot__core',
          });
          if (isHovered) core.setAttribute('filter', `url(#${glowFilterId})`);

          // Generous transparent hit target for effortless clicking/hovering
          const hit = svgEl('circle', {
            cx,
            cy,
            r: 12,
            fill: 'transparent',
            class: 'study-eval-dot__hit',
          });

          g.append(halo, core, hit);

          const enterDot = () => {
            this.hoveredCursorPath = dot.path;
            this.hoveredPlot = undefined;
            this.clearPreview();
            g.classList.add('is-hovered');
            halo.setAttribute('r', '13.5');
            core.setAttribute('r', '7.4');
            core.setAttribute('filter', `url(#${glowFilterId})`);
            this.showTooltip({
              x: cx,
              y: cy,
              color,
              moveLabel: dot.moveLabel,
              evalLabel: dot.evalLabel,
              branchLabel: dot.branchLabel,
              path: dot.path,
              isActive: dot.isActive,
              fromCursorDot: true,
            });
          };

          const leaveDot = () => {
            if (this.hoveredCursorPath === dot.path) this.hoveredCursorPath = undefined;
            g.classList.remove('is-hovered');
            halo.setAttribute('r', dot.isActive ? '9' : '7.5');
            core.setAttribute('r', dot.isActive ? '5.6' : '4.6');
            core.removeAttribute('filter');
            this.hideTooltip();
          };

          g.addEventListener('pointerenter', enterDot);
          g.addEventListener('pointerleave', leaveDot);
          g.addEventListener('focus', enterDot);
          g.addEventListener('blur', leaveDot);
          g.addEventListener('click', e => {
            e.stopPropagation();
            this.hoveredCursorPath = undefined;
            this.hoveredPlot = undefined;
            this.hideTooltip();
            this.onJump(dot.path);
          });
          g.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              this.hoveredCursorPath = undefined;
              this.hoveredPlot = undefined;
              this.hideTooltip();
              this.onJump(dot.path);
            }
          });

          dotsLayer.append(g);
        });

        frag.append(dotsLayer);
      }
    }

    this.svg.replaceChildren(frag);
  }

  private branchCoords(branch: EvalBranch, data: EvalGraphData): { x: number; y: number }[] {
    const coords: { x: number; y: number }[] = [];
    if (!branch.isMainline && branch.forkAnchor && branch.forkAnchor.ply >= data.minPly) {
      coords.push({
        x: this.xForPly(branch.forkAnchor.ply, data),
        y: this.yForValue(branch.forkAnchor.value),
      });
    }
    for (const pt of branch.points) {
      if (pt.ply < data.minPly) continue;
      coords.push({
        x: this.xForPly(pt.ply, data),
        y: this.yForValue(pt.value),
      });
    }
    return coords;
  }

  private findActiveBranchId(branches: readonly EvalBranch[], activePath: TreePath): string | undefined {
    const exact = branches.find(b => b.points.some(p => p.path === activePath));
    if (exact) return exact.id;
    return branches.find(b => b.isMainline)?.id;
  }

  private findTargetAtCoords(mx: number, my: number): HoveredTarget | undefined {
    const data = this.graphData;
    if (!data) return undefined;
    const lightTheme = isLightTheme();

    // Prefer a close direct hit on ANY branch point; otherwise snap along active/mainline by X
    let bestPoint: { branch: EvalBranch; pt: EvalPoint; x: number; y: number; dist: number } | undefined;
    for (const branch of data.branches) {
      for (const pt of branch.points) {
        if (pt.ply < data.minPly) continue;
        const x = this.xForPly(pt.ply, data);
        const y = this.yForValue(pt.value);
        const dist = Math.hypot(x - mx, y - my);
        if (dist <= 16 && (!bestPoint || dist < bestPoint.dist)) {
          bestPoint = { branch, pt, x, y, dist };
        }
      }
    }

    if (!bestPoint) {
      const activeId = this.findActiveBranchId(data.branches, this.state.activePath);
      const preferred = data.branches.find(b => b.id === activeId) ?? data.mainlineBranch ?? data.branches[0];
      if (preferred) {
        let nearestX = Infinity;
        for (const pt of preferred.points) {
          if (pt.ply < data.minPly) continue;
          const x = this.xForPly(pt.ply, data);
          const dx = Math.abs(x - mx);
          if (dx < nearestX) {
            nearestX = dx;
            bestPoint = { branch: preferred, pt, x, y: this.yForValue(pt.value), dist: dx };
          }
        }
      }
    }

    if (!bestPoint) return undefined;

    const color = branchColor(bestPoint.branch.colorIndex, lightTheme);
    return {
      x: bestPoint.x,
      y: bestPoint.y,
      color,
      moveLabel: bestPoint.pt.moveLabel,
      evalLabel: bestPoint.pt.evalLabel,
      branchLabel: bestPoint.branch.label,
      path: bestPoint.pt.path,
      isActive: bestPoint.pt.path === this.state.activePath,
      fromCursorDot: false,
    };
  }

  private readonly onSvgPointerMove = (e: PointerEvent) => {
    if (this.hoveredCursorPath || !this.graphData) return;
    const target = e.target as Element | null;
    if (target?.closest('.study-eval-dot')) return;

    const rect = this.svg.getBoundingClientRect();
    const hit = this.findTargetAtCoords(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit) {
      this.hoveredPlot = undefined;
      this.clearPreview();
      this.hideTooltip();
      return;
    }

    this.hoveredPlot = hit;
    this.renderPreview(hit.x, hit.y, hit.color);
    this.showTooltip(hit);
  };

  private readonly onSvgPointerLeave = () => {
    this.hoveredCursorPath = undefined;
    this.hoveredPlot = undefined;
    this.clearPreview();
    this.hideTooltip();
  };

  private readonly onSvgClick = (e: MouseEvent) => {
    const target = e.target as Element | null;
    const dotEl = target?.closest<SVGGElement>('.study-eval-dot');
    if (dotEl) {
      const path = dotEl.dataset.path;
      if (path !== undefined) {
        this.hoveredCursorPath = undefined;
        this.hoveredPlot = undefined;
        this.hideTooltip();
        this.onJump(path);
      }
      return;
    }

    const rect = this.svg.getBoundingClientRect();
    const hit = this.findTargetAtCoords(e.clientX - rect.left, e.clientY - rect.top) ?? this.hoveredPlot;
    if (hit) {
      this.hoveredCursorPath = undefined;
      this.hoveredPlot = undefined;
      this.clearPreview();
      this.hideTooltip();
      this.onJump(hit.path);
    }
  };

  private renderPreview(x: number, y: number, color: string): void {
    if (!this.previewGroup) return;
    const { top, bottom } = this.pad;
    this.previewGroup.replaceChildren(
      svgEl('line', {
        x1: x,
        x2: x,
        y1: top,
        y2: this.height - bottom,
        class: 'study-eval-preview__line',
      }),
      svgEl('circle', {
        cx: x,
        cy: y,
        r: 4.2,
        fill: color,
        class: 'study-eval-preview__dot',
      }),
    );
  }

  private clearPreview(): void {
    this.previewGroup?.replaceChildren();
  }

  private showTooltip(target: HoveredTarget): void {
    this.tooltip.hidden = false;
    this.tooltip.replaceChildren();

    const row = document.createElement('div');
    row.className = 'study-eval-tooltip__row';

    const swatch = document.createElement('span');
    swatch.className = 'study-eval-tooltip__swatch';
    swatch.style.backgroundColor = target.color;

    const move = document.createElement('span');
    move.className = 'study-eval-tooltip__move';
    move.textContent = target.moveLabel;

    const score = document.createElement('span');
    score.className = 'study-eval-tooltip__score';
    score.textContent = target.evalLabel;

    row.append(swatch, move, score);

    const meta = document.createElement('div');
    meta.className = 'study-eval-tooltip__meta';
    const actionHint = target.isActive ? this.state.labels.currentMove : this.state.labels.clickToJump;
    meta.textContent = `${target.branchLabel} · ${actionHint}`;

    this.tooltip.append(row, meta);

    // Measure and clamp smartly inside container so tooltip never clips at edges
    const tipW = this.tooltip.offsetWidth || 130;
    const tipH = this.tooltip.offsetHeight || 42;
    const margin = 8;
    const offset = 12;

    let left = target.x + offset;
    if (left + tipW + margin > this.width) left = target.x - tipW - offset;
    left = Math.max(margin, Math.min(this.width - tipW - margin, left));

    let top = target.y - tipH / 2;
    top = Math.max(margin, Math.min(this.height - tipH - margin, top));

    this.tooltip.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  }

  private hideTooltip(): void {
    this.tooltip.hidden = true;
  }
}
