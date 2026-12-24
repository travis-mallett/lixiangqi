import type { ExplorerData } from '@lixiangqi/explorer';

import { isEmpty, type Prop, prop } from 'lib';
import { winningChances } from 'lib/ceval';
import type { XiangqiSide as Color } from 'lib/game/xiangqi';
import { path as treePath } from 'lib/tree/tree';
import type { TreeNode } from 'lib/tree/types';

import type AnalyseCtrl from '../ctrl';
import { evalSwings } from '../nodeFinder';

export interface RetroCtrl {
  isSolving(): boolean;
  current: Prop<Retrospection | null>;
  feedback: Prop<Feedback>;
  color: Color;
  isPlySolved(ply: Ply): boolean;
  onJump(): void;
  jumpToNext(): void;
  skip(): void;
  viewSolution(): void;
  hideComputerLine(node: TreeNode): boolean;
  showBadNode(): TreeNode | undefined;
  onCeval(): void;
  onMergeAnalysisData(): void;
  completion(): [number, number];
  reset(): void;
  flip(): void;
  preventGoingToNextMove(): boolean;
  close(): void;
  node(): TreeNode;
  redraw: Redraw;
  forceCeval(): boolean;
}

interface NodeWithPath {
  node: TreeNode;
  path: string;
}

interface Retrospection {
  fault: NodeWithPath;
  prev: NodeWithPath;
  solution: NodeWithPath;
  openingUcis: Uci[];
}

type Feedback = 'find' | 'eval' | 'win' | 'fail' | 'view' | 'offTrack';

export function start(root: AnalyseCtrl): void {
  const color = root.bottomColor();
  const game = root.data.game;
  let candidateNodes: TreeNode[] = [];
  const explorerCancelPlies: number[] = [];
  let solvedPlies: number[] = [];
  const current = prop<Retrospection | null>(null);
  const feedback = prop<Feedback>('find');

  function safeRedraw() {
    if (!site.blindMode) root.redraw();
  }

  // TODO these functions return false positives for variation plies.
  const isPlySolved = (ply: Ply): boolean => solvedPlies.includes(ply);
  const isPlyLearnCandidate = (ply: Ply): boolean => candidateNodes.some(n => n.ply === ply);

  function findNextNode(): TreeNode | undefined {
    const colorModulo = color === 'red' ? 1 : 0;
    candidateNodes = evalSwings(
      root.mainline,
      n => n.ply % 2 === colorModulo && !explorerCancelPlies.includes(n.ply),
    );
    return candidateNodes.find(n => !isPlySolved(n.ply));
  }

  function jumpToNext(): void {
    feedback('find');
    const node = findNextNode();
    if (!node) {
      current(null);
      return safeRedraw();
    }
    const fault = {
      node,
      path: root.mainlinePlyToPath(node.ply),
    };
    const prevPath = treePath.init(fault.path);
    const prev = {
      node: root.tree.nodeAtPath(prevPath),
      path: prevPath,
    };
    const solutionNode = prev.node.children.find(n => !!n.comp)!;
    current({
      fault,
      prev,
      solution: {
        node: solutionNode,
        path: treePath.append(prevPath, solutionNode.id),
      },
      openingUcis: [],
    });
    // fetch opening explorer moves
    if (game.division && (!game.division.middle || fault.node.ply < game.division.middle)) {
      const stillCurrent = () => root.retro?.current === current && current()?.fault === fault;
      root.explorer.fetchMasterOpening(prev.node.fen).then((res: ExplorerData) => {
        const cur = current();
        if (!cur || !stillCurrent()) return;
        const ucis: Uci[] = [];
        res.moves.forEach(m => {
          if (m.red + m.draws + m.black > 1) ucis.push(m.move);
        });
        if (ucis.includes(fault.node.uci!)) {
          explorerCancelPlies.push(fault.node.ply);
          setTimeout(() => {
            if (stillCurrent()) jumpToNext();
          }, 100);
        } else {
          cur.openingUcis = ucis;
          current(cur);
        }
      });
    }
    root.userJump(prev.path);
    safeRedraw();
  }

  function onJump(): void {
    const node = root.node,
      fb = feedback(),
      cur = current();
    if (!cur) return;
    if (
      (fb === 'eval' && cur.fault.node.ply !== node.ply) ||
      (fb === 'offTrack' && cur.prev.path === root.path)
    ) {
      feedback('find');
      root.setAutoShapes();
      return;
    }
    if (isSolving() && cur.fault.node.ply === node.ply) {
      if (cur.openingUcis.includes(node.uci!) || node.state.checkmate || node.comp)
        onWin(); // found in opening explorer, checkmate ends the game, or comp solution line
      else if (node.eval)
        onFail(); // the move that was played in the game
      else {
        feedback('eval');
        checkCeval();
      }
    } else if (isSolving() && cur.prev.path !== root.path) feedback('offTrack');
    root.setAutoShapes();
  }

  const isCevalReady = (node: TreeNode): boolean =>
    Boolean(
      node.ceval && (node.ceval.bestmove || node.ceval.nodes >= 1_000_000 || (node.ceval.millis ?? 0) > 3000),
    );

  function checkCeval(): void {
    const node = root.node,
      cur = current();
    if (!cur || feedback() !== 'eval' || cur.fault.node.ply !== node.ply) return;
    if (isCevalReady(node)) {
      const diff = winningChances.povDiff(color, node.ceval!, cur.prev.node.eval!);
      if (diff > -0.04) onWin();
      else onFail();
    }
  }

  function onWin(): void {
    solveCurrent();
    if (site.blindMode) jumpToNext();
    feedback('win');
    safeRedraw();
  }

  function onFail(): void {
    feedback('fail');
    const bad = {
      node: root.node,
      path: root.path,
    };
    root.userJump(current()!.prev.path);
    if (!root.tree.pathIsMainline(bad.path) && isEmpty(bad.node.children)) root.tree.deleteNodeAt(bad.path);
    safeRedraw();
  }

  function viewSolution() {
    feedback('view');
    root.userJump(current()!.solution.path);
    solveCurrent();
  }

  function skip() {
    solveCurrent();
    jumpToNext();
  }

  function solveCurrent() {
    if (current()) solvedPlies.push(current()!.fault.node.ply);
  }

  const hideComputerLine = (node: TreeNode): boolean =>
    isPlyLearnCandidate(node.ply) && !isPlySolved(node.ply);

  function showBadNode(): TreeNode | undefined {
    const cur = current();
    return cur && isSolving() && cur.prev.path === root.path ? cur.fault.node : undefined;
  }

  const isSolving = (): boolean => ['find', 'fail'].includes(feedback());

  function onMergeAnalysisData() {
    if (isSolving() && !current()) jumpToNext();
  }

  // The first jump synchronously reads root.retro for navigation and board arrows.
  root.retro = {
    current,
    color,
    isPlySolved,
    onJump,
    jumpToNext,
    skip,
    viewSolution,
    hideComputerLine,
    showBadNode,
    onCeval: checkCeval,
    onMergeAnalysisData,
    feedback,
    isSolving,
    completion: () => [solvedPlies.length, candidateNodes.length],
    reset() {
      solvedPlies = [];
      jumpToNext();
    },
    flip() {
      root.flip();
    },
    preventGoingToNextMove: () => {
      const cur = current();
      return isSolving() && !!cur && root.path === cur.prev.path;
    },
    close: root.toggleRetro,
    node: () => root.node,
    redraw: root.redraw,
    forceCeval: () => feedback() === 'eval',
  };
  jumpToNext();
}
