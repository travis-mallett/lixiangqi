import { povChances } from 'lib/ceval/winningChances';
import { replayXiangqiVariation, type CommentAuthor, type VariationMove } from 'lib/game/xiangqiNotation';
import { formatMoveComment, parseMoveComment } from 'lib/notation';
import { completeNode } from 'lib/tree/node';
import * as treeOps from 'lib/tree/ops';
import type { Glyph, Shape, TreeComment, TreeNode, TreeNodeBase, TreePath } from 'lib/tree/types';

import type AnalyseCtrl from '../ctrl';
import {
  toggleNodeGlyphs,
  type AnalysisBatch,
  type AnalysisPersistence,
  type AnalysisScope,
  type CommentSubmissionResult,
  type Evaluation,
  type TagArray,
} from './types';

export const LOCAL_COMMENT_ID = 'local';

const STRUCTURAL_METADATA_KEYS = new Set(['variant', 'fen', 'setup', 'ruleset', 'moveformat']);

const JUDGMENT_GLYPHS = {
  inaccuracy: { id: 6, symbol: '?!', name: 'Dubious move' } satisfies Glyph,
  mistake: { id: 2, symbol: '?', name: 'Mistake' } satisfies Glyph,
  blunder: { id: 4, symbol: '??', name: 'Blunder' } satisfies Glyph,
};

function computeAdviceJudgment(
  color: 'red' | 'black',
  prev: Evaluation,
  next: Evaluation,
): Glyph | undefined {
  if (prev.cp !== undefined && next.cp !== undefined) {
    const loss = povChances(color, prev) - povChances(color, next);
    if (loss >= 0.3) return JUDGMENT_GLYPHS.blunder;
    if (loss >= 0.2) return JUDGMENT_GLYPHS.mistake;
    if (loss >= 0.1) return JUDGMENT_GLYPHS.inaccuracy;
    return undefined;
  }

  const sign = color === 'red' ? 1 : -1;
  const prevMate = prev.mate !== undefined ? prev.mate * sign : undefined;
  const nextMate = next.mate !== undefined ? next.mate * sign : undefined;
  const prevPovCp = prev.cp !== undefined ? prev.cp * sign : 0;
  const nextPovCp = next.cp !== undefined ? next.cp * sign : 0;

  // MateCreated: opponent gained forced checkmate against the mover
  if (prevMate === undefined && nextMate !== undefined && nextMate < 0) {
    if (prevPovCp < -999) return JUDGMENT_GLYPHS.inaccuracy;
    if (prevPovCp < -700) return JUDGMENT_GLYPHS.mistake;
    return JUDGMENT_GLYPHS.blunder;
  }

  // MateLost: mover lost a forced checkmate sequence
  if (prevMate !== undefined && prevMate > 0 && (nextMate === undefined || nextMate < 0)) {
    if (nextMate === undefined && nextPovCp > 999) return JUDGMENT_GLYPHS.inaccuracy;
    if (nextMate === undefined && nextPovCp > 700) return JUDGMENT_GLYPHS.mistake;
    return JUDGMENT_GLYPHS.blunder;
  }

  return undefined;
}

function buildCompBranch(moves: readonly VariationMove[], parentPath: TreePath): TreeNode | undefined {
  let child: TreeNodeBase | undefined;
  for (let i = moves.length - 1; i >= 0; i--) {
    const step = moves[i];
    child = {
      id: step.move,
      ply: step.state.ply,
      fen: step.state.fen,
      uci: step.move,
      notation: step.notation,
      chineseNotation: step.chineseNotation,
      state: step.state,
      comp: true,
      children: child ? [child] : [],
    };
  }
  return child ? completeNode(child, parentPath) : undefined;
}

export class LocalAnalysisPersistence implements AnalysisPersistence {
  constructor(private readonly ctrl: AnalyseCtrl) {}

  scopeId(): string {
    return this.ctrl.idbTree.storageId;
  }

  canContribute(): boolean {
    return (!!this.ctrl.opts.inGame || !this.ctrl.ongoing) && !this.ctrl.isEmbed;
  }

  canWrite(): boolean {
    return this.canContribute();
  }

  readOnlyCommentReason(): string {
    return this.ctrl.ongoing ? i18n.site.analysisCommentsDisabledWhilePlaying : '';
  }

  private myCommentId(): string {
    return this.ctrl.opts?.userId || LOCAL_COMMENT_ID;
  }

  isMyComment(comment: TreeComment): boolean {
    const userId = this.ctrl.opts?.userId;
    if (userId) {
      return (comment.by.kind === 'user' && comment.by.id === userId) || comment.id === LOCAL_COMMENT_ID;
    }
    return comment.id === LOCAL_COMMENT_ID;
  }

  private commentAuthor(): CommentAuthor {
    const id = this.ctrl.opts?.userId;
    return id ? { kind: 'user', id, name: id } : { kind: 'unknown' };
  }

  setComment(scopeId: string, path: TreePath, text: string): CommentSubmissionResult {
    if (scopeId !== this.scopeId() || !this.canWrite() || !this.ctrl.tree.pathExists(path))
      return { sent: false };
    const node = this.ctrl.tree.nodeAtPath(path);
    const existing = node.comments?.find(c => this.isMyComment(c));
    const commentId = existing?.id ?? this.myCommentId();
    if (!text.trim()) {
      this.ctrl.tree.deleteCommentAt(commentId, path);
    } else {
      this.ctrl.tree.setCommentAt(
        {
          id: commentId,
          by: existing?.by ?? this.commentAuthor(),
          text,
        },
        path,
      );
    }
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
    return { sent: true, immediateAck: true };
  }

  setCommentTitle(
    scopeId: string,
    path: TreePath,
    commentId: string,
    title: string,
  ): CommentSubmissionResult {
    if (scopeId !== this.scopeId() || !this.canWrite() || !this.ctrl.tree.pathExists(path))
      return { sent: false };
    const node = this.ctrl.tree.nodeAtPath(path);
    const existing = node.comments?.find(c => c.id === commentId);
    if (!existing) return { sent: false };
    const { body } = parseMoveComment(existing.text);
    const nextText = formatMoveComment(title, body);
    if (!nextText.trim()) {
      this.ctrl.tree.deleteCommentAt(commentId, path);
    } else {
      this.ctrl.tree.setCommentAt(
        {
          id: commentId,
          by: existing?.by ?? this.commentAuthor(),
          text: nextText,
        },
        path,
      );
    }
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
    return { sent: true, immediateAck: true };
  }

  deleteComment(scopeId: string, path: TreePath, commentId: string): void {
    if (scopeId !== this.scopeId() || !this.canWrite() || !this.ctrl.tree.pathExists(path)) return;
    this.ctrl.tree.deleteCommentAt(commentId, path);
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
  }

  toggleGlyph(scopeId: string, path: TreePath, glyph: Glyph): void {
    if (scopeId !== this.scopeId() || !this.canWrite() || !this.ctrl.tree.pathExists(path)) return;
    const node = this.ctrl.tree.nodeAtPath(path);
    const next = toggleNodeGlyphs(node.glyphs ?? [], glyph);
    this.ctrl.tree.setGlyphsAt(next, path);
    if (this.ctrl.path === path) this.ctrl.setAutoShapes();
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
  }

  getTags(): TagArray[] {
    const metadata = this.ctrl.tree.root.metadata;
    if (!metadata) return [];
    return Object.entries(metadata).filter(([key]) => !STRUCTURAL_METADATA_KEYS.has(key.toLowerCase()));
  }

  setTag(scopeId: string, name: string, value: string): void {
    if (scopeId !== this.scopeId() || !this.canWrite()) return;
    const trimmedName = name.trim();
    if (!trimmedName || STRUCTURAL_METADATA_KEYS.has(trimmedName.toLowerCase())) return;
    const current = { ...this.ctrl.tree.root.metadata };
    const existingKey = Object.keys(current).find(k => k.toLowerCase() === trimmedName.toLowerCase());
    const nextValue = value.slice(0, 140).trim();
    if (!nextValue) {
      if (existingKey) delete current[existingKey];
    } else {
      current[existingKey ?? trimmedName] = nextValue;
    }
    this.ctrl.tree.root.metadata = Object.keys(current).length ? current : undefined;
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
  }

  showRatings(): boolean {
    return this.ctrl.synthetic || this.ctrl.opts.explorer.showRatings;
  }

  onBoardMarksChange(shapes: Shape[]): void {
    if (!this.canWrite()) return;
    this.ctrl.tree.setShapes(shapes, this.ctrl.path);
    void this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
  }

  promote(_path: TreePath, _toMainline: boolean): void {
    void this.ctrl.idbTree.saveMoves();
  }

  forceVariation(_path: TreePath, _force: boolean): void {
    void this.ctrl.idbTree.saveMoves();
  }

  deleteNode(_path: TreePath): void {
    void this.ctrl.idbTree.saveMoves();
  }

  async saveBatchEvaluations(
    scopeId: string,
    _scope: AnalysisScope,
    batch: AnalysisBatch,
    signal?: AbortSignal,
  ): Promise<void> {
    const { tree } = this.ctrl;
    const { root } = tree;
    if (
      !this.canWrite() ||
      scopeId !== this.scopeId() ||
      batch.initialFen !== root.fen ||
      batch.ruleset !== root.ruleset
    )
      throw new Error('Analysis position changed');

    const nodes = batch.nodes.map(({ path, evaluation }) => ({ node: tree.nodeAtPath(path), evaluation }));
    const byNode = new Map(nodes.map(({ node, evaluation }) => [node, evaluation]));
    const mainline = treeOps.mainlineNodeList(root);
    const advice: { parent: TreeNode; node: TreeNode; judgment: Glyph; branch?: TreeNode }[] = [];
    const moves: string[] = [];
    for (let i = 1; i < mainline.length; i++) {
      signal?.throwIfAborted();
      const parent = mainline[i - 1],
        node = mainline[i];
      const prev = byNode.get(parent),
        next = byNode.get(node);
      if (prev && next && prev.variation[0] && prev.variation[0] !== node.uci) {
        const judgment = computeAdviceJudgment(parent.state.turn, prev, next);
        if (judgment) {
          let branch: TreeNode | undefined;
          if (
            batch.includeAdviceBranches &&
            root.state.variant !== 'banqi' &&
            root.state.variant !== 'jieqi'
          ) {
            try {
              const replay = await replayXiangqiVariation(
                root.fen,
                moves,
                batch.ruleset,
                prev.variation,
                signal,
              );
              branch = buildCompBranch(replay.moves, parent.path);
            } catch {
              signal?.throwIfAborted();
              // Keep the score when the optional advice line cannot be replayed offline.
            }
          }
          advice.push({ parent, node, judgment, branch });
        }
      }
      moves.push(node.uci!);
    }

    signal?.throwIfAborted();
    if (
      tree !== this.ctrl.tree ||
      !this.canWrite() ||
      nodes.some(({ node }) => !tree.pathExists(node.path) || tree.nodeAtPath(node.path) !== node)
    )
      throw new Error('Analysis tree changed');
    for (const { node, evaluation } of nodes) {
      node.eval = {
        cp: evaluation.cp,
        mate: evaluation.mate,
        best: evaluation.variation[0],
        depth: evaluation.depth,
        fen: node.fen,
      };
    }
    for (const { parent, node, judgment, branch } of advice) {
      if (treeOps.mainlineChild(parent) !== node || !tree.pathIsMainline(node.path)) continue;
      if (!node.glyphs?.length) tree.setGlyphsAt([judgment], node.path);
      if (branch) {
        const existing = treeOps.childById(parent, branch.id);
        if (existing) treeOps.mergeBranches(existing, branch);
        else tree.addNode(branch, parent.path);
      }
    }
    this.ctrl.mainline = treeOps.mainlineNodeList(root);
    await this.ctrl.idbTree.saveMoves();
    this.ctrl.redraw();
  }
}
