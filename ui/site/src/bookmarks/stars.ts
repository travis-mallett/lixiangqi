import { debounce } from 'lib/async';

import { bookmarks, type Target } from './api';

const selector = 'button.bookmark[data-bookmark]';
type Star = HTMLButtonElement;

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
    for (let i = 0; i < stars.length; i += 50) {
      const batch = stars.slice(i, i + 50);
      const keys = batch.map(star => star.dataset.bookmark!);
      bookmarks
        .summary(keys.map(key => JSON.parse(key)))
        .then(({ items }) => {
          batch.forEach((star, n) => {
            if (star.dataset.bookmark === keys[n] && !star.hasAttribute('aria-pressed')) mark(star, items[n]);
          });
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
    if (!star || star.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    const key = star.dataset.bookmark!;
    const target: Target = JSON.parse(key);
    const update = (saved: boolean, delta = 0) =>
      root.querySelectorAll<Star>(selector).forEach(button => {
        if (button.dataset.bookmark === key) mark(button, saved, delta);
      });
    star.disabled = true;
    try {
      const editor = await import('./editor');
      const edit = async () => {
        const {
          items: [item],
          folders,
        } = await bookmarks.lookup(target);
        update(!!item);
        if (item) await editor.editBookmark(item, folders, removed => update(!removed, removed ? -1 : 0));
      };
      if (star.classList.contains('bookmarked')) return await edit();
      const { item, created } = await bookmarks.save(target);
      if (!created) return await edit();
      update(true, 1);
      editor.savedNotice(edit, async () => {
        await bookmarks.remove([item.id], item.editedAt);
        update(false, -1);
      });
    } catch {
      site.announce({ msg: i18n.site.bookmarkError });
    } finally {
      star.disabled = false;
    }
  });
}
