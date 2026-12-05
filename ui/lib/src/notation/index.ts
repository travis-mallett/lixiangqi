import type { EngineScore } from '../ceval/engines/pikafishProtocol';
import { selectXiangqiNotation, type XiangqiNotationStyle } from '../game/xiangqi';
import type { TreeComment } from '../tree/types';

export { selectXiangqiNotation, type XiangqiNotationStyle };
export type { EngineScore };

export interface MoveTurnMeta {
  mover: 'red' | 'black';
  number: number;
}

export interface ParsedMoveComment {
  title: string;
  body: string;
}

export const MAX_INLINE_TITLE_LENGTH = 120;

export const UNKNOWN_EVALUATION: EngineScore = Object.freeze({});

/**
 * Format a single Xiangqi/variant move label according to the active notation preference,
 * preserving piece letters (such as English WXF `P` for soldier/pawn) and reveal suffixes.
 */
export function formatMoveNotation(
  english: string,
  chinese?: string,
  style: XiangqiNotationStyle = 'english',
  reveal?: string | null,
): string {
  return selectXiangqiNotation(english, chinese, style, reveal);
}

/** Derive the moving side and 1-based fullmove number from the post-move rules state. */
export function moveTurnMeta(state: { turn: 'red' | 'black'; fen: string }): MoveTurnMeta {
  const mover: 'red' | 'black' = state.turn === 'black' ? 'red' : 'black';
  const fullmove = Number.parseInt(state.fen.trim().split(/\s+/)[5] ?? '1', 10);
  return { mover, number: mover === 'black' ? Math.max(1, fullmove - 1) : Math.max(1, fullmove) };
}

/** Format inline turn prefix (`1.` for Red, `1...` when Black starts a line, empty otherwise). */
export function formatMovePrefix(move: { mover: string; number: number }, firstInLine: boolean): string {
  if (move.mover === 'red') return `${move.number}.`;
  return firstInLine ? `${move.number}...` : '';
}

export function displayedEvaluation(
  incoming: EngineScore | undefined,
  previous: EngineScore = UNKNOWN_EVALUATION,
): EngineScore {
  return incoming?.redCp !== undefined || incoming?.redMate !== undefined ? incoming : previous;
}

export function evaluationShare(score?: EngineScore): number {
  if (score?.redMate !== undefined) return score.redMate > 0 ? 100 : score.redMate < 0 ? 0 : 50;
  if (score?.redCp === undefined) return 50;
  return Math.max(3, Math.min(97, 50 + 47 * Math.tanh(score.redCp / 300)));
}

export function formatEvaluation(score: EngineScore = UNKNOWN_EVALUATION): string {
  if (score?.redMate !== undefined)
    return score.redMate > 0 ? `+M${score.redMate}` : `−M${Math.abs(score.redMate)}`;
  if (score?.redCp === undefined) return '—';
  const pawns = score.redCp / 100;
  return `${pawns >= 0 ? '+' : '−'}${Math.abs(pawns).toFixed(2)}`;
}

const TITLE_START = /^\s*\[%title\s+/;

/**
 * Parse a move comment string into an optional PGN-compatible inline title (`[%title ...]`)
 * and the main commentary body.
 *
 * Comments without `[%title ...]` return `{ title: '', body: raw }` unchanged.
 */
export function parseMoveComment(raw: string): ParsedMoveComment {
  const start = TITLE_START.exec(raw);
  if (start) {
    for (let i = start[0].length; i < raw.length; i++) {
      if (raw[i] === '\\') {
        i++;
        if (raw[i] === '\r' || raw[i] === '\n') break;
      } else if (raw[i] === ']') {
        const title = raw
          .slice(start[0].length, i)
          .replace(/\\([\]\\])/g, '$1')
          .trim();
        return { title, body: raw.slice(i + 1).replace(/^[ \t]*\n?/, '') };
      }
    }
  }
  return { title: '', body: raw };
}

/**
 * Serialize an optional inline title and commentary body back into standard PGN comment text.
 * When `title` is empty, `body` is returned verbatim so existing comments and pending drafts
 * are never altered.
 */
export function formatMoveComment(title: string, body: string): string {
  const cleanTitle = title
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_INLINE_TITLE_LENGTH);
  if (!cleanTitle) return body;
  const escaped = cleanTitle.replace(/([\\\]])/g, '\\$1');
  const tag = `[%title ${escaped}]`;
  const trimmedBody = body.trim();
  return trimmedBody ? `${tag} ${body}` : tag;
}

export function extractInlineTitles(
  comments: readonly TreeComment[] | undefined,
): { comment: TreeComment; title: string }[] {
  if (!comments?.length) return [];
  const titles: { comment: TreeComment; title: string }[] = [];
  for (const comment of comments) {
    const { title } = parseMoveComment(comment.text);
    if (title) titles.push({ comment, title });
  }
  return titles;
}

export function extractCommentBodies(
  comments: readonly TreeComment[] | undefined,
): { comment: TreeComment; body: string }[] {
  if (!comments?.length) return [];
  const bodies: { comment: TreeComment; body: string }[] = [];
  for (const comment of comments) {
    const { body } = parseMoveComment(comment.text);
    if (body.trim()) bodies.push({ comment, body });
  }
  return bodies;
}

export function hasCommentBody(comments: readonly TreeComment[] | undefined): boolean {
  return extractCommentBodies(comments).length > 0;
}

export function firstCommentBodyPreview(comments: readonly TreeComment[] | undefined): string {
  const bodies = extractCommentBodies(comments);
  return bodies.map(entry => entry.body.trim()).join('\n\n');
}

/**
 * Original two-roller Chinese handscroll (手卷) SVG icon for move comments/annotations.
 * Uses `fill="currentColor"` so it adapts cleanly to dark/light themes and monochrome menus.
 */
export const HANDSCROLL_SVG: string =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">' +
  '<rect x="1" y="2" width="2.4" height="12" rx="1.1"/>' +
  '<rect x="12.6" y="2" width="2.4" height="12" rx="1.1"/>' +
  '<path fill-rule="evenodd" d="M4.2 3.3h7.6v9.4H4.2V3.3zm1.3 2.7v1.3h5V6h-5zm0 2.7V10h3.6V8.7H5.5z"/>' +
  '</svg>';

/** Compact lightbulb/insight SVG icon for Interactive Lesson on-demand move hints. */
export const HINT_SVG: string =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">' +
  '<path d="M8 1.5a4.25 4.25 0 0 0-2.45 7.72c.46.33.75.85.8 1.43h3.3c.05-.58.34-1.1.8-1.43A4.25 4.25 0 0 0 8 1.5zm-1.55 10.2h3.1v1.05a1.55 1.55 0 0 1-3.1 0V11.7z"/>' +
  '</svg>';

/** Compact branching-fork SVG icon indicating collapsed/hidden child variations on a move. */
export const VARIATION_SVG: string =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="4" cy="4" r="1.6" fill="currentColor" stroke="none"/>' +
  '<circle cx="12" cy="4" r="1.6" fill="currentColor" stroke="none"/>' +
  '<circle cx="8" cy="12.5" r="1.6" fill="currentColor" stroke="none"/>' +
  '<path d="M4 5.6v1.2a2.2 2.2 0 0 0 2.2 2.2H8v2"/>' +
  '<path d="M12 5.6v1.2a2.2 2.2 0 0 1-2.2 2.2H8"/>' +
  '</svg>';
