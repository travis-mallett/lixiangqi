import type { Glyph, Shape, TreeComment, TreePath } from 'lib/tree/types';
import { json } from 'lib/xhr';

import type AnalyseCtrl from '../ctrl';
import type StudyCtrl from '../study/studyCtrl';
import type {
  AnalysisBatch,
  AnalysisPersistence,
  AnalysisScope,
  CommentSubmissionResult,
  TagArray,
} from './types';

export class StudyPersistence implements AnalysisPersistence {
  constructor(
    private readonly ctrl: AnalyseCtrl,
    private readonly study: StudyCtrl,
  ) {}

  scopeId(): string {
    return this.study.data.chapter.id;
  }

  canContribute(): boolean {
    return this.study.members.canContribute();
  }

  canWrite(): boolean {
    return this.study.isWriting() && this.canContribute();
  }

  readOnlyCommentReason(): string {
    return this.canContribute()
      ? 'Press REC to comment moves'
      : 'Only the study members can comment on moves';
  }

  isMyComment(comment: TreeComment): boolean {
    return comment.by.kind === 'user' && comment.by.id === this.ctrl.opts?.userId;
  }

  setComment(scopeId: string, path: TreePath, text: string): CommentSubmissionResult {
    const sent = Boolean(this.study.makeChange('setComment', { ch: scopeId, path, text }));
    return { sent };
  }

  setCommentTitle(
    scopeId: string,
    path: TreePath,
    commentId: string,
    title: string,
  ): CommentSubmissionResult {
    const sent = Boolean(this.study.makeChange('setComment', { ch: scopeId, path, id: commentId, title }));
    return { sent };
  }

  deleteComment(scopeId: string, path: TreePath, commentId: string): void {
    this.study.makeChange('deleteComment', { ch: scopeId, path, id: commentId });
  }

  toggleGlyph(scopeId: string, path: TreePath, glyph: Glyph): void {
    this.study.makeChange('toggleGlyph', { id: glyph.id, ch: scopeId, path });
  }

  getTags(): TagArray[] {
    return this.study.data.chapter.tags;
  }

  setTag(scopeId: string, name: string, value: string): void {
    this.study.makeChange('setTag', {
      chapterId: scopeId,
      name,
      value: value.slice(0, 140),
    });
  }

  showRatings(): boolean {
    return this.study.data.showRatings;
  }

  onBoardMarksChange(shapes: Shape[]): void {
    this.study.onBoardMarksChange(shapes);
  }

  promote(path: TreePath, toMainline: boolean): void {
    this.study.promote(path, toMainline);
  }

  forceVariation(path: TreePath, force: boolean): void {
    this.study.forceVariation(path, force);
  }

  deleteNode(path: TreePath): void {
    this.study.deleteNode(path);
  }

  async saveBatchEvaluations(
    scopeId: string,
    _scope: AnalysisScope,
    batch: AnalysisBatch,
    signal?: AbortSignal,
  ): Promise<void> {
    if (!this.canContribute() || scopeId !== this.scopeId()) throw new Error('Analysis chapter changed');
    const timeout = AbortSignal.timeout(20000);
    await json(`/study/${this.study.data.id}/${scopeId}/local-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!signal?.aborted && scopeId === this.scopeId()) await this.study.xhrReload();
  }
}
