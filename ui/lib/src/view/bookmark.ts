import { hl, type VNode } from './snabbdom';

export const filters = ['game', 'pro', 'puzzle', 'position', 'study', 'article'] as const;
export type Filter = (typeof filters)[number];

export interface Target {
  kind: Filter | 'chapter';
  ref: string;
  fen?: string;
  variant?: string;
  source?: string;
  ply?: number;
  database?: string;
  path?: string;
}

function starAttrs(target: Target, title: string): Record<string, string> {
  return { type: 'button', title, 'aria-label': title, 'data-bookmark': JSON.stringify(target) };
}

export type BookmarkStar = HTMLButtonElement & { matchesSnapshot?: () => boolean };

export function bookmarkStar(
  target: Target,
  title: string,
  label?: string,
  matchesSnapshot?: BookmarkStar['matchesSnapshot'],
): VNode {
  return hl(
    'button.bookmark',
    { attrs: starAttrs(target, title), props: { matchesSnapshot } },
    label ? [hl('span', label)] : [],
  );
}

export function bookmarkButton(target: Target, title: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.className = 'bookmark';
  for (const [key, value] of Object.entries(starAttrs(target, title))) button.setAttribute(key, value);
  return button;
}
