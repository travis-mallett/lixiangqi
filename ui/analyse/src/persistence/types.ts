import type { Glyph, Shape, TreeComment, TreePath } from 'lib/tree/types';

export type TagArray = [string, string];
export type TagMap = Map<string, string>;

export type AnalysisScope = 'mainline' | 'currentLine' | 'all';

export interface Evaluation {
  cp?: number;
  mate?: number;
  depth: number;
  variation: string[];
}

export interface NodeEvaluation {
  path: string;
  evaluation: Evaluation;
}

export interface AnalysisBatch {
  initialFen: string;
  ruleset: string;
  nodes: NodeEvaluation[];
  includeAdviceBranches: boolean;
}

export interface CommentSubmissionResult {
  sent: boolean;
  immediateAck?: boolean;
}

export interface AnalysisPersistence {
  scopeId(): string;
  canContribute(): boolean;
  canWrite(): boolean;
  readOnlyCommentReason(): string;
  isMyComment(comment: TreeComment): boolean;
  setComment(scopeId: string, path: TreePath, text: string): CommentSubmissionResult;
  setCommentTitle(scopeId: string, path: TreePath, commentId: string, title: string): CommentSubmissionResult;
  deleteComment(scopeId: string, path: TreePath, commentId: string): void;
  toggleGlyph(scopeId: string, path: TreePath, glyph: Glyph): void;
  getTags(): TagArray[];
  setTag(scopeId: string, name: string, value: string): void;
  showRatings(): boolean;
  onBoardMarksChange(shapes: Shape[]): void;
  promote(path: TreePath, toMainline: boolean): void;
  forceVariation(path: TreePath, force: boolean): void;
  deleteNode(path: TreePath): void;
  saveBatchEvaluations(
    scopeId: string,
    scope: AnalysisScope,
    batch: AnalysisBatch,
    signal?: AbortSignal,
  ): Promise<void>;
}

const MOVE_ASSESSMENT_IDS = new Set([1, 2, 3, 4, 5, 6, 7, 22]);
const POSITION_ASSESSMENT_IDS = new Set([10, 13, 14, 15, 16, 17, 18, 19]);

export function glyphCategory(id: number): number {
  if (MOVE_ASSESSMENT_IDS.has(id)) return 1;
  if (POSITION_ASSESSMENT_IDS.has(id)) return 2;
  return 0;
}

/** Toggle a NAG glyph on a node's glyph list, matching server `XiangqiGlyph.Glyphs.toggle`. */
export function toggleNodeGlyphs(existing: readonly Glyph[], glyph: Glyph): Glyph[] {
  if (existing.some(g => g.id === glyph.id)) {
    return existing.filter(g => g.id !== glyph.id);
  }
  const category = glyphCategory(glyph.id);
  return [...existing.filter(g => category === 0 || glyphCategory(g.id) !== category), glyph];
}
