import { chessDbEvaluation } from 'lib/ceval/chessDbScore';
import type { ExplorerResult } from 'lib/ceval/view/suggestions';
import { povChances } from 'lib/ceval/winningChances';
import type { TreeWrapper } from 'lib/tree';
import * as treePath from 'lib/tree/path';
import type { CloudEval, Glyph, PvData, TreeNode, TreePath } from 'lib/tree/types';

export function cloudBookEval(result: ExplorerResult, fen: FEN): CloudEval | undefined {
  if (!result.available || !result.moves.length) return undefined;
  const pvs: PvData[] = [];
  for (const move of result.moves) {
    const score = chessDbEvaluation(move, fen);
    if (!score) continue;
    pvs.push({
      moves: move.pvMoves.length ? [...move.pvMoves] : [move.move],
      ...(score.redCp !== undefined ? { cp: score.redCp } : {}),
      ...(score.redMate !== undefined ? { mate: score.redMate } : {}),
    });
  }
  if (!pvs.length) return undefined;
  const best = pvs[0];
  return {
    cloud: true,
    fen,
    depth: 40,
    nodes: 0,
    bestmove: best.moves[0],
    ...(best.cp !== undefined ? { cp: best.cp } : {}),
    ...(best.mate !== undefined ? { mate: best.mate } : {}),
    pvs,
  };
}

const glyphs: Record<string, Glyph> = {
  inaccuracy: { id: 6, symbol: '?!', name: 'Inaccuracy' },
  mistake: { id: 2, symbol: '?', name: 'Mistake' },
  blunder: { id: 4, symbol: '??', name: 'Blunder' },
};

export default class LiveAnnotate {
  private readonly glyphs = new Map<TreePath, Glyph>();

  readonly get = this.glyphs.get.bind(this.glyphs);

  readonly onNewCeval = (path: TreePath, node: TreeNode, tree: TreeWrapper): void => {
    const parent = tree.parentNode(path);
    this.update(path, node, parent);
    node.children.forEach(child => this.update(treePath.append(path, child.id), child, node));
  };

  private readonly liveGlyph = (node: TreeNode, parent: TreeNode): Glyph | undefined => {
    if (!parent.ceval || node.uci === parent.ceval.bestmove) return undefined;
    const postMoveEval = parent.ceval.pvs.find(pv => node.uci === pv.moves[0]) ?? node.ceval;
    if (!postMoveEval) return undefined;
    const color = node.ply % 2 === 1 ? 'red' : 'black';
    const loss = povChances(color, parent.ceval) - povChances(color, postMoveEval);
    if (loss > 0.3) return glyphs.blunder;
    if (loss > 0.2) return glyphs.mistake;
    if (loss > 0.1) return glyphs.inaccuracy;
    return undefined;
  };

  private readonly update = (path: TreePath, node: TreeNode, parent: TreeNode): void => {
    if (!path.length) return;
    const glyph = this.liveGlyph(node, parent);
    if (glyph) this.glyphs.set(path, glyph);
    else this.glyphs.delete(path);
  };
}
