import { debounce } from 'lib/async';
import type { BookmarkStar as Star } from 'lib/view/bookmark';

import { bookmarks, type Target } from './api';

const selector = 'button.bookmark[data-bookmark]';

// A chapter snapshot saved before paths were recorded may identify one line.
// Ask the already loaded study only when a lookup is due, never on each redraw.
function candidates(star: Star, target: Target): Target[] {
  return target.path !== undefined && star.matchesSnapshot?.()
    ? [target, { ...target, path: undefined }]
    : [target];
}

function mark(star: Star, saved: boolean, delta = 0) {
  star.classList.toggle('bookmarked', saved);
  star.setAttribute('aria-pressed', String(saved));
  if (delta) {
    const counter = star.querySelector('.bookmark-count');
    if (counter) counter.textContent = String(Math.max(0, Number(counter.textContent) + delta) || '');
  }
}

// A board can change targets several times during one replay. Batch visible
// stars, wait for navigation to settle and discard stale lookup responses.
export function initBookmarkStars() {
  const root = document.getElementById('main-wrap');
  if (!root || document.getElementById('bookmarks')) return;
  const pending = new Set<Star>();
  const flush = debounce(() => {
    const stars = [...pending].filter(star => star.isConnected && star.dataset.bookmark);
    pending.clear();
    for (let i = 0; i < stars.length;) {
      const targets: Target[] = [];
      const batch: { star: Star; key: string; start: number; end: number }[] = [];
      while (i < stars.length && targets.length < 50) {
        const star = stars[i];
        const key = star.dataset.bookmark!;
        const choices = candidates(star, JSON.parse(key));
        const start = targets.length;
        if (start + choices.length > 50) break;
        batch.push({ star, key, start, end: targets.push(...choices) });
        i++;
      }
      bookmarks
        .summary(targets)
        .then(({ items }) => {
          for (const { star, key, start, end } of batch) {
            if (star.dataset.bookmark === key && !star.hasAttribute('aria-pressed'))
              mark(star, items.slice(start, end).some(Boolean));
          }
        })
        .catch(() => {
          // Saving is idempotent, so a click still works during a failed lookup.
        });
    }
  }, 350);
  function enqueue(star: Star) {
    if (star.hasAttribute('aria-pressed')) return;
    pending.add(star);
    flush();
  }

  root.querySelectorAll<Star>(selector).forEach(enqueue);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof HTMLButtonElement) {
        const star = record.target;
        if (!star.matches(selector) || record.oldValue === star.dataset.bookmark) continue;
        star.classList.remove('bookmarked');
        star.removeAttribute('aria-pressed');
        enqueue(star);
      }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLButtonElement && node.matches(selector)) enqueue(node);
        else if (node instanceof HTMLElement && node.childElementCount)
          node.querySelectorAll<Star>(selector).forEach(enqueue);
      }
    }
  }).observe(root, {
    childList: true,
    subtree: true,
    attributeFilter: ['data-bookmark'],
    attributeOldValue: true,
  });

  root.addEventListener('click', async event => {
    const star = event.target instanceof Element && event.target.closest<Star>(selector);
    if (!star || star.disabled || star.hasAttribute('aria-busy')) return;
    event.preventDefault();
    event.stopPropagation();
    const key = star.dataset.bookmark!;
    const target: Target = JSON.parse(key);
    const update = (saved: boolean, delta = 0) =>
      root.querySelectorAll<Star>(selector).forEach(button => {
        if (button.dataset.bookmark === key) mark(button, saved, delta);
      });
    const returnFocus = () => {
      const same = (button: Star) => button.dataset.bookmark === key;
      const origin =
        star.isConnected && same(star) ? star : [...root.querySelectorAll<Star>(selector)].find(same);
      origin?.focus({ preventScroll: true });
    };
    // Keep the trigger focusable so closing a native dialog restores its keyboard position.
    star.setAttribute('aria-busy', 'true');
    try {
      const choices = candidates(star, target);
      const initialFocus = document.activeElement;
      const editor = await import('./editor');
      const edit = async (focus = initialFocus) => {
        const { items, folders } = await bookmarks.lookup(choices);
        const item = items.find(Boolean);
        update(!!item);
        if (item && document.activeElement === focus)
          await editor.editBookmark(item, folders, removed => update(!removed, removed ? -1 : 0));
        return !!item;
      };
      if (star.classList.contains('bookmarked')) {
        if ((await edit()) || target.path === undefined) return;
      } else if (choices.length > 1 && !star.hasAttribute('aria-pressed') && (await edit())) return;
      const { item, created } = await bookmarks.save(target);
      if (!created) {
        await edit();
        return;
      }
      update(true, 1);
      editor.savedNotice(
        async () => {
          await edit(document.activeElement);
        },
        async () => {
          await bookmarks.remove([item.id], item.editedAt);
          update(false, -1);
        },
        returnFocus,
      );
    } catch {
      site.announce({ msg: i18n.site.bookmarkError });
    } finally {
      star.removeAttribute('aria-busy');
    }
  });
}
