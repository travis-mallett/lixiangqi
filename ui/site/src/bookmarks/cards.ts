import { displayLocale } from 'lib/i18n';
import { licon } from 'lib/licon';
import { initMiniBoardWhenNear } from 'lib/view';

import type { Bookmark, Filter } from './api';
import { button, checkbox, el } from './dom';

const date = new Intl.DateTimeFormat(displayLocale, { dateStyle: 'medium' });

export function typeLabel(type: Filter | 'chapter') {
  const t = i18n.site;
  return {
    game: t.games,
    pro: t.bookmarkProGames,
    puzzle: t.puzzles,
    position: t.bookmarkPositions,
    study: t.bookmarkStudies,
    chapter: t.bookmarkStudies,
    article: t.bookmarkArticles,
  }[type];
}

function preview(item: Bookmark) {
  const frame = el('span', 'bookmark-thumb');
  frame.setAttribute('aria-hidden', 'true');
  // Only consume the server's public preview. Puzzle previews contain the
  // unsolved board, with no moves, variations, annotations or highlights.
  if (item.url && item.fen && item.variant === 'threeKingdoms') {
    const board = el('span');
    board.dataset.threeKingdomsPosition = item.fen;
    frame.append(board);
  } else if (item.url && item.fen) {
    const board = el('span', 'mini-board cg-wrap is2d');
    frame.append(board);
    initMiniBoardWhenNear(board, {
      fen: item.fen,
      purpose: 'preview',
      orientation: item.target.kind === 'puzzle' && item.fen.includes(' b ') ? 'black' : 'red',
    });
  } else
    frame.dataset.icon = !item.url
      ? licon.NotAllowed
      : item.target.kind === 'article'
        ? licon.InkQuill
        : licon.Book;
  return frame;
}

export function card(item: Bookmark, edited: boolean, edit: () => void, select: () => void) {
  const t = i18n.site;
  const title = item.name || item.title || t.bookmarkUnavailable;
  const check = checkbox(title);
  check.onchange = select;
  const star = button('', edit, 'bookmark bookmarked');
  star.setAttribute('aria-label', t.bookmarkEdit);
  star.setAttribute('aria-pressed', 'true');
  star.title = t.bookmarkEdit;
  const label = el('span', 'bookmark-kind', typeLabel(item.target.kind));
  const header = el('div', 'bookmark-card-head', check, label, star);
  const text = el('span', 'bookmark-text');
  const heading = el('strong', '', title);
  heading.dir = 'auto';
  text.append(heading);
  if (!item.url && item.name) text.append(el('span', 'bookmark-ident', t.bookmarkUnavailable));
  else if (item.name && item.title && item.name !== item.title)
    text.append(el('span', 'bookmark-ident', item.title));
  if (item.notes) {
    const excerpt = el('span', 'bookmark-note', item.notes);
    excerpt.dir = 'auto';
    text.append(excerpt);
  }

  const primary = item.url ? el('a', 'bookmark-primary') : el('div', 'bookmark-primary');
  if (primary instanceof HTMLAnchorElement && item.url) primary.href = item.url;
  primary.append(preview(item), text);
  const timestamp = edited ? item.editedAt : item.savedAt;
  const time = el('time', '', date.format(timestamp));
  time.dateTime = new Date(timestamp).toISOString();
  time.title = edited ? t.bookmarkEdited : t.bookmarkDate;
  const footer = el('div', 'bookmark-card-footer', time);
  if (item.url && item.sourceUrl && item.target.kind === 'position') {
    const source = el('a', '', t.bookmarkSource);
    source.href = item.sourceUrl;
    footer.append(source);
  }
  return el('article', 'bookmark-card', header, primary, footer);
}
