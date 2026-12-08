import { winningChances } from 'lib/ceval';
import { plyToTurn } from 'lib/game/chess';
import { childById, mainlineChild, mainlineFirst } from 'lib/tree/ops';
import { append as appendPath, ids as pathIds, root as rootPath } from 'lib/tree/path';
import type { TreeNodeBase, TreePath } from 'lib/tree/types';

export type EvalChartDisplayMode = 'all' | 'mainline' | 'currentLine';
export type EvalNotationStyle = 'english' | 'chinese';

export const EVAL_CHART_Y_MAX = 1.05;

export const BRANCH_COLORS_DARK = [
  '#f06a2b', // Mainline: warm vermilion-orange
  '#38bdf8', // Branch 1: sky cyan
  '#34d399', // Branch 2: emerald
  '#c084fc', // Branch 3: violet
  '#fbbf24', // Branch 4: amber gold
  '#fb7185', // Branch 5: rose
  '#2dd4bf', // Branch 6: teal
  '#818cf8', // Branch 7: indigo
] as const;

export const BRANCH_COLORS_LIGHT = [
  '#d85000', // Mainline: deep vermilion-orange
  '#0284c7', // Branch 1: ocean blue
  '#059669', // Branch 2: emerald
  '#7c3aed', // Branch 3: vivid violet
  '#d97706', // Branch 4: rich amber
  '#e11d48', // Branch 5: crimson rose
  '#0d9488', // Branch 6: deep teal
  '#4f46e5', // Branch 7: indigo
] as const;

export function branchColor(colorIndex: number, lightTheme: boolean): string {
  const palette = lightTheme ? BRANCH_COLORS_LIGHT : BRANCH_COLORS_DARK;
  return palette[colorIndex % palette.length];
}

export interface EvalPoint {
  ply: number;
  value: number;
  path: TreePath;
  moveLabel: string;
  evalLabel: string;
}

export interface EvalBranch {
  id: string;
  index: number;
  colorIndex: number;
  isMainline: boolean;
  label: string;
  forkAnchor?: { ply: number; value: number };
  points: EvalPoint[];
}

export interface EvalGraphData {
  branches: EvalBranch[];
  mainlineBranch?: EvalBranch;
  minPly: number;
  maxPly: number;
  totalBranchCount: number;
}

export interface CursorIntersection {
  branchIndex: number;
  colorIndex: number;
  isMainline: boolean;
  branchLabel: string;
  ply: number;
  value: number;
  path: TreePath;
  moveLabel: string;
  evalLabel: string;
  isActive: boolean;
}

function nodeEval(node: Pick<TreeNodeBase, 'ceval' | 'eval'>) {
  return node.ceval ?? node.eval;
}

/**
 * Red-perspective logarithmic win-chance in [-1, +1], matching ui/chart/src/evaluation.ts.
 * Prefers live engine `ceval` over stored `eval` so the chart stays in sync with the move list.
 */
export function evalWinValue(node: Pick<TreeNodeBase, 'ceval' | 'eval' | 'ply'>): number | null {
  const ev = nodeEval(node);
  if (ev?.mate !== undefined) return ev.mate === 0 ? (node.ply % 2 === 1 ? 1 : -1) : Math.sign(ev.mate);
  if (ev?.cp !== undefined) return winningChances.povChances('red', { cp: ev.cp });
  return null;
}

export function formatEvalScore(node: Pick<TreeNodeBase, 'ceval' | 'eval'>): string {
  const ev = nodeEval(node);
  if (ev?.mate !== undefined) return `#${ev.mate}`;
  if (ev?.cp === undefined) return '';
  const cp = ev.cp;
  const pawns = Math.max(-99, Math.min(99, Math.round(cp / 10) / 10));
  if (pawns === 0) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function formatEvalMoveLabel(
  node: Pick<TreeNodeBase, 'ply' | 'notation' | 'chineseNotation' | 'uci'>,
  notationStyle: EvalNotationStyle = 'english',
): string {
  const move =
    notationStyle === 'chinese'
      ? (node.chineseNotation ?? node.notation ?? node.uci ?? '')
      : (node.notation ?? node.uci ?? '');
  if (!move) return 'Start';
  const turn = plyToTurn(node.ply);
  const isRed = (node.ply & 1) === 1;
  return isRed ? `${turn}. ${move}` : `${turn}...${move}`;
}

function nodeStepId(node: TreeNodeBase): string {
  return node.id ?? node.uci ?? '';
}

/**
 * Decompose the tree into mainline + variation branches containing evaluated moves.
 * Each variation branch records its parent's evaluated point as `forkAnchor` so its curve
 * visually splits out of its parent line at the exact fork ply.
 */
export function extractEvalBranches(
  root: TreeNodeBase,
  mode: EvalChartDisplayMode = 'all',
  notationStyle: EvalNotationStyle = 'english',
  labels: { mainLine: string; variation: (n: number) => string } = {
    mainLine: i18n.site.analysisMainLine,
    variation: n => i18n.site.analysisVariationNumber(n),
  },
  activePath: TreePath = rootPath,
): EvalGraphData {
  const allBranches: EvalBranch[] = [];
  let variationCounter = 0;

  const collectBranch = (
    startNode: TreeNodeBase,
    startPath: TreePath,
    isMainline: boolean,
    forkAnchor?: { ply: number; value: number },
  ) => {
    const branchIndex = allBranches.length;
    const label = isMainline ? labels.mainLine : labels.variation(++variationCounter);
    const points: EvalPoint[] = [];
    const deferredForks: Array<{
      child: TreeNodeBase;
      childPath: TreePath;
      anchor?: { ply: number; value: number };
    }> = [];

    let cur: TreeNodeBase | undefined = startNode;
    let curPath: TreePath = startPath;

    // On mainline, startNode is root; we step into mainline moves (and record forks off root too)
    if (isMainline) {
      const rootVal = evalWinValue(root);
      const orderedRootChildren = mainlineFirst(root.children ?? []);
      const mainChild = mainlineChild(root);
      for (const child of orderedRootChildren) {
        if (child === mainChild) continue;
        const step = nodeStepId(child);
        if (!step) continue;
        deferredForks.push({
          child,
          childPath: appendPath(rootPath, step),
          anchor: rootVal !== null ? { ply: root.ply, value: rootVal } : undefined,
        });
      }
      if (mainChild) {
        const step = nodeStepId(mainChild);
        cur = mainChild;
        curPath = step ? appendPath(rootPath, step) : rootPath;
      } else {
        cur = undefined;
      }
    }

    while (cur) {
      const val = evalWinValue(cur);
      if (val !== null) {
        points.push({
          ply: cur.ply,
          value: val,
          path: curPath,
          moveLabel: formatEvalMoveLabel(cur, notationStyle),
          evalLabel: formatEvalScore(cur),
        });
      }

      const children = cur.children ?? [];
      let next: TreeNodeBase | undefined;
      let forks: TreeNodeBase[] = [];
      if (isMainline) {
        const ordered = mainlineFirst(children);
        next = mainlineChild(cur);
        forks = ordered.filter(c => c !== next);
      } else if (children.length) {
        next = children[0];
        forks = children.slice(1);
      }

      const anchor = val !== null ? { ply: cur.ply, value: val } : undefined;
      for (const fork of forks) {
        const step = nodeStepId(fork);
        if (!step) continue;
        deferredForks.push({
          child: fork,
          childPath: appendPath(curPath, step),
          anchor,
        });
      }

      if (next) {
        const step = nodeStepId(next);
        curPath = step ? appendPath(curPath, step) : curPath;
        cur = next;
      } else {
        cur = undefined;
      }
    }

    if (points.length > 0) {
      allBranches.push({
        id: isMainline ? 'mainline' : startPath,
        index: branchIndex,
        colorIndex: allBranches.length,
        isMainline,
        label,
        forkAnchor,
        points,
      });
    } else if (!isMainline) {
      // Undo counter increment for un-evaluated branches (e.g. comp PV stubs without scores)
      variationCounter--;
    }

    for (const fork of deferredForks) {
      collectBranch(fork.child, fork.childPath, false, fork.anchor);
    }
  };

  collectBranch(root, rootPath, true);

  const totalBranchCount = allBranches.length;
  const mainlineBranch = allBranches.find(b => b.isMainline);
  let visibleBranches: EvalBranch[];

  if (mode === 'mainline') {
    visibleBranches = allBranches.filter(b => b.isMainline);
  } else if (mode === 'currentLine') {
    const activeBranch = allBranches.find(b => b.points.some(p => p.path === activePath)) ?? mainlineBranch;
    const points: EvalPoint[] = [];
    let cur: TreeNodeBase | undefined = root;
    let curPath: TreePath = rootPath;
    let onMainline = true;

    for (const stepId of pathIds(activePath)) {
      const next: TreeNodeBase | undefined = childById(cur, stepId);
      if (!next) break;
      if (onMainline && next !== mainlineChild(cur)) onMainline = false;
      curPath = appendPath(curPath, nodeStepId(next) || stepId);
      cur = next;
      const val = evalWinValue(cur);
      if (val !== null) {
        points.push({
          ply: cur.ply,
          value: val,
          path: curPath,
          moveLabel: formatEvalMoveLabel(cur, notationStyle),
          evalLabel: formatEvalScore(cur),
        });
      }
    }

    // Continue along the active line past activePath to the end of that branch
    while (cur) {
      const next: TreeNodeBase | undefined = onMainline ? mainlineChild(cur) : cur.children?.[0];
      if (!next) break;
      const step = nodeStepId(next);
      curPath = step ? appendPath(curPath, step) : curPath;
      cur = next;
      const val = evalWinValue(cur);
      if (val !== null) {
        points.push({
          ply: cur.ply,
          value: val,
          path: curPath,
          moveLabel: formatEvalMoveLabel(cur, notationStyle),
          evalLabel: formatEvalScore(cur),
        });
      }
    }

    visibleBranches =
      points.length > 0
        ? [
            {
              id: activeBranch?.id ?? 'currentLine',
              index: activeBranch?.index ?? 0,
              colorIndex: activeBranch?.colorIndex ?? 0,
              isMainline: onMainline,
              label: activeBranch?.label ?? labels.mainLine,
              points,
            },
          ]
        : mainlineBranch
          ? [mainlineBranch]
          : [];
  } else {
    visibleBranches = allBranches;
  }

  let minPly = Infinity;
  let maxPly = -Infinity;
  for (const branch of visibleBranches) {
    if (branch.forkAnchor) {
      if (branch.forkAnchor.ply < minPly) minPly = branch.forkAnchor.ply;
      if (branch.forkAnchor.ply > maxPly) maxPly = branch.forkAnchor.ply;
    }
    for (const pt of branch.points) {
      if (pt.ply < minPly) minPly = pt.ply;
      if (pt.ply > maxPly) maxPly = pt.ply;
    }
  }

  if (!isFinite(minPly)) {
    minPly = root.ply + 1;
    maxPly = root.ply + 2;
  } else {
    // Only include root.ply (ply 0) if a variation forks directly from root; otherwise start at move 1.
    const hasRootFork = visibleBranches.some(b => !b.isMainline && b.forkAnchor?.ply === root.ply);
    if (!hasRootFork && minPly === root.ply) minPly = root.ply + 1;
    if (maxPly <= minPly) maxPly = minPly + 1;
  }

  return {
    branches: visibleBranches,
    mainlineBranch,
    minPly,
    maxPly,
    totalBranchCount,
  };
}

/**
 * Find every visible branch intersection dot at `currentPly`.
 * Active branch dot is ordered last so it renders on top when not hovering.
 */
export function findCursorIntersections(
  branches: readonly EvalBranch[],
  currentPly: number,
  activePath: TreePath,
): CursorIntersection[] {
  const dots: CursorIntersection[] = [];
  for (const branch of branches) {
    const pt = branch.points.find(p => p.ply === currentPly);
    if (!pt) continue;
    dots.push({
      branchIndex: branch.index,
      colorIndex: branch.colorIndex,
      isMainline: branch.isMainline,
      branchLabel: branch.label,
      ply: pt.ply,
      value: pt.value,
      path: pt.path,
      moveLabel: pt.moveLabel,
      evalLabel: pt.evalLabel,
      isActive: pt.path === activePath,
    });
  }
  // Keep inactive variations first, mainline near top, active dot on top
  dots.sort((a, b) => Number(a.isActive) - Number(b.isActive) || Number(a.isMainline) - Number(b.isMainline));
  return dots;
}

/**
 * Compute subtle symmetric horizontal offsets ONLY for dots that collide vertically at the same ply,
 * ensuring every variant intersection dot on the vertical cursor is independently hoverable & clickable.
 */
export function resolveDotOffsets(ys: readonly number[], minGap = 11, spread = 6.5): number[] {
  const count = ys.length;
  const offsets = Array.from({ length: count }, () => 0);
  if (count <= 1) return offsets;

  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  let start = 0;
  while (start < count) {
    let end = start + 1;
    while (end < count && order[end].y - order[end - 1].y < minGap) end++;
    const clusterSize = end - start;
    if (clusterSize > 1) {
      const center = (clusterSize - 1) / 2;
      for (let k = 0; k < clusterSize; k++) {
        offsets[order[start + k].i] = (k - center) * spread * 2;
      }
    }
    start = end;
  }
  return offsets;
}

/**
 * Build a Fritsch-Carlson monotone cubic Bezier SVG path through sorted (x, y) points.
 * Smooth and modern without ever overshooting evaluation bounds.
 */
export function buildSmoothCurvePath(coords: readonly { x: number; y: number }[]): string {
  const n = coords.length;
  if (n === 0) return '';
  if (n === 1) return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  if (n === 2) {
    return `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)} L ${coords[1].x.toFixed(2)} ${coords[1].y.toFixed(2)}`;
  }

  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dxi = Math.max(0.001, coords[i + 1].x - coords[i].x);
    const dyi = coords[i + 1].y - coords[i].y;
    dx.push(dxi);
    dy.push(dyi);
    m.push(dyi / dxi);
  }

  const tangents = Array.from({ length: n }, () => 0);
  tangents[0] = m[0];
  tangents[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]);
    }
  }

  // Clamp tangents to preserve monotonicity
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(m[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const alpha = tangents[i] / m[i];
      const beta = tangents[i + 1] / m[i];
      const norm = Math.hypot(alpha, beta);
      if (norm > 3) {
        const tau = 3 / norm;
        tangents[i] = tau * alpha * m[i];
        tangents[i + 1] = tau * beta * m[i];
      }
    }
  }

  let d = `M ${coords[0].x.toFixed(2)} ${coords[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const step = dx[i] / 3;
    const cp1x = coords[i].x + step;
    const cp1y = coords[i].y + tangents[i] * step;
    const cp2x = coords[i + 1].x - step;
    const cp2y = coords[i + 1].y - tangents[i + 1] * step;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${coords[i + 1].x.toFixed(2)} ${coords[i + 1].y.toFixed(2)}`;
  }
  return d;
}
