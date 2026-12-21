import { destroyMiniBoards } from 'lib/view/miniBoard';

// Compare server markup, never the changing clock, animation and board DOM.
// An href alone misses a changed replay, player label or public position.
const markup = new WeakMap<Element, string>();

export function refreshRecentGames(recent: Element, incoming: Element): void {
  const retained = new Map<string, Element>();
  for (const card of recent.children) {
    const source = markup.get(card);
    if (source) retained.set(source, card);
  }
  let cursor = recent.firstElementChild;
  for (const card of Array.from(incoming.children)) {
    const source = card.outerHTML;
    const match = retained.get(source);
    retained.delete(source);
    const next = match ?? card;
    if (!match) markup.set(next, source);
    if (next !== cursor) recent.insertBefore(next, cursor);
    cursor = next.nextElementSibling;
  }
  while (cursor) {
    const old = cursor;
    cursor = old.nextElementSibling;
    destroyMiniBoards(old);
    old.remove();
  }
}
