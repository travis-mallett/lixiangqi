import { debounce } from 'lib/async';
import { numberFormat } from 'lib/i18n';
import { licon } from 'lib/licon';
import { pubsub } from 'lib/pubsub';
import { storedBooleanProp } from 'lib/storage';
import { confirm, destroyMiniBoards } from 'lib/view';

import { bookmarks, filters, type Query, type Results, type Folder } from './bookmarks/api';
import { card, typeLabel } from './bookmarks/cards';
import { button, checkbox, el } from './bookmarks/dom';
import { assignFolders, editBookmark, editFolder } from './bookmarks/editor';

const pageSize = 24;

export function initModule() {
  const t = i18n.site;
  const root = document.getElementById('bookmarks')!;
  const type = new URLSearchParams(location.search).get('type');
  const kid = document.body.classList.contains('kid');
  const visibleTypes = filters.filter(key => !kid || key === 'game' || key === 'puzzle');
  const query: Query = { type: visibleTypes.find(key => key === type), q: '', sort: 'date', page: 1 };
  const list = storedBooleanProp('bookmarks.list', false);
  const sidebar = el('aside', 'bookmark-sidebar');
  const toolbar = el('div', 'bookmark-tools');
  const folderSelect = el('div', 'bookmark-mobile');
  const filterBar = el('nav', 'bookmark-filters');
  const description = el('div', 'bookmark-description');
  const bulk = el('div', 'bookmark-bulk');
  const items = el('div', 'bookmark-items');
  const pages = el('nav', 'bookmark-pages');
  const status = el('div', 'bookmark-status');
  status.setAttribute('role', 'status');
  const content = el(
    'section',
    'bookmark-content',
    folderSelect,
    toolbar,
    filterBar,
    description,
    bulk,
    status,
    items,
    pages,
  );
  sidebar.append(root.querySelector('h1')!);
  root.append(sidebar, content);

  const search = el('input');
  search.type = 'search';
  search.placeholder = kid ? t.search : t.bookmarkSearch;
  search.setAttribute('aria-label', search.placeholder);
  search.maxLength = 100;
  search.autocomplete = 'off';
  const searchField = el('label', 'bookmark-search', search);
  searchField.dataset.icon = licon.Search;
  const searchAfterTyping = debounce(() => {
    if (query.q !== search.value.trim()) reload();
  }, 250);
  search.oninput = searchAfterTyping;
  const sort = el('select');
  sort.setAttribute('aria-label', t.bookmarkSort);
  sort.append(
    new Option(t.bookmarkDate, 'date'),
    new Option(t.name, 'name'),
    new Option(t.bookmarkEdited, 'edited'),
  );
  sort.onchange = () => {
    query.sort = sort.value as Query['sort'];
    reload();
  };
  const gridButton = button(t.bookmarkGrid, () => setLayout(false), '', licon.Multiboard);
  const listButton = button(t.list, () => setLayout(true), '', licon.List);
  function setLayout(compact: boolean) {
    list(compact);
    gridButton.setAttribute('aria-pressed', String(!compact));
    listButton.setAttribute('aria-pressed', String(compact));
    items.classList.toggle('compact', compact);
  }
  setLayout(list());
  toolbar.append(searchField, sort, el('div', 'bookmark-views', gridButton, listButton));

  for (const key of [undefined, ...visibleTypes]) {
    const filter = button(key ? typeLabel(key) : t.historyAll, () => {
      query.type = key;
      // Keep only the public filter in history, never names, folders or notes.
      history.replaceState(null, '', key ? '?type=' + key : location.pathname);
      for (const node of filterBar.children) node.setAttribute('aria-pressed', String(node === filter));
      reload();
    });
    filter.setAttribute('aria-pressed', String(query.type === key));
    filterBar.append(filter);
  }
  filterBar.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  function showFolders(result: Results) {
    const names = new Set<string>();
    const duplicates = new Set<string>();
    for (const { name } of result.folders) {
      if (names.has(name)) duplicates.add(name);
      names.add(name);
    }
    const select = el('select');
    select.setAttribute('aria-label', t.bookmarkFolders);
    const choose = (id?: string) => {
      query.folder = id || undefined;
      reload();
    };
    select.onchange = () => choose(select.value);
    const create = () => editFolder(undefined, folder => choose(folder?.id));
    const edit = (folder: Folder) =>
      editFolder(folder, updated => {
        if (!updated && query.folder === folder.id) choose();
        else reload(query.page);
      });
    const editButton = (folder: Folder) =>
      button(
        t.bookmarkEditFolder + ' · ' + folder.name,
        () => edit(folder),
        'bookmark-folder-edit',
        licon.Pencil,
      );
    const row = (title: string, count: number, folder?: Folder, id = folder?.id) => {
      if (folder?.description && duplicates.has(title)) title += ' · ' + folder.description;
      const active = id === query.folder;
      const label = button(title, () => choose(id), 'bookmark-folder');
      label.replaceChildren(el('span', '', title), el('small', '', numberFormat(count)));
      label.title = folder?.description || title;
      label.setAttribute('aria-pressed', String(active));
      const node = el('div', 'bookmark-folder-row', label);
      if (folder) node.append(editButton(folder));
      select.append(new Option(title + ' (' + numberFormat(count) + ')', id || '', false, active));
      return node;
    };
    const current = result.folders.find(folder => folder.id === query.folder);
    const nav = el(
      'nav',
      '',
      row(t.bookmarkAll, result.all),
      row(t.bookmarkUnfiled, result.unfiled, undefined, 'unfiled'),
      el('h2', '', t.bookmarkFolders),
      ...result.folders.map(folder => row(folder.name, folder.count, folder)),
    );
    const add = button(t.bookmarkNewFolder, create, 'bookmark-create text');
    add.dataset.icon = licon.PlusButton;
    nav.append(add);
    sidebar.querySelector('nav')?.remove();
    sidebar.append(nav);
    folderSelect.replaceChildren(select);
    if (current) folderSelect.append(editButton(current));
    folderSelect.append(button(t.bookmarkNewFolder, create, 'bookmark-create', licon.PlusButton));
    description.textContent = current?.description || '';
  }

  function showItems(result: Results) {
    const check = checkbox(t.bookmarkSelectPage);
    const count = el('span');
    const selected = () => result.items.filter((_, i) => checks[i].checked).map(item => item.id);
    const refresh = () => reload(query.page);
    const assign = button(t.bookmarkFolders, () => assignFolders(selected(), result.folders, refresh));
    const remove = button(
      t.bookmarkRemoveSelected,
      async () => {
        const ids = selected();
        if (!(await confirm(t.bookmarkDeletePrompt, t.bookmarkRemoveSelected))) return;
        try {
          await bookmarks.remove(ids);
          refresh();
        } catch {
          site.announce({ msg: t.bookmarkError });
        }
      },
      'bookmark-remove',
    );
    const actions = kid ? el('div', '', remove) : el('div', '', assign, remove);
    function updateSelection() {
      const n = selected().length;
      actions.hidden = !n;
      check.checked = n === checks.length;
      check.indeterminate = !!n && !check.checked;
      count.textContent = n
        ? numberFormat(n) + ' / ' + numberFormat(result.total)
        : t.nbBookmarks(result.total);
    }
    check.onchange = () => {
      for (const box of checks) box.checked = check.checked;
      updateSelection();
    };
    const rows = result.items.map(item => {
      const edit = async () => {
        // A nested folder save must not replace the trigger while the outer editor is open.
        let changed = false;
        await editBookmark(item, result.folders, () => {
          changed = true;
        });
        if (changed) refresh();
      };
      const row = card(item, query.sort === 'edited', edit, updateSelection);
      row.dataset.id = item.id;
      return row;
    });
    const checks = rows.map(row => row.querySelector('input')!);
    // Capture the current focus after the request. A user may have moved to a different card.
    const focused = document.activeElement?.closest<HTMLElement>('.bookmark-card');
    const prior =
      focused && items.contains(focused) && document.activeElement?.matches('button.bookmark')
        ? [...items.children].indexOf(focused)
        : -1;
    destroyMiniBoards(items);
    items.replaceChildren(...rows);
    if (prior >= 0) {
      const row =
        rows.find(row => row.dataset.id === focused?.dataset.id) ?? rows[Math.min(prior, rows.length - 1)];
      (row?.querySelector<HTMLButtonElement>('button.bookmark') ?? search).focus();
    }
    if (items.querySelector('[data-three-kingdoms-position]'))
      void site.asset.loadEsm('threeKingdoms.mini').then(() => pubsub.emit('content-loaded', items));
    bulk.replaceChildren(el('label', '', check, count), actions);
    bulk.hidden = !rows.length;
    updateSelection();
    status.textContent = rows.length ? '' : result.all ? t.autocompleteNoResults : t.bookmarkEmpty;
    const last = Math.ceil(result.total / pageSize);
    pages.replaceChildren();
    if (last > 1) {
      const go = (page: number) => {
        reload(page);
        root.scrollIntoView({ block: 'start' });
      };
      const previous = button(t.previous, () => go(query.page - 1));
      previous.disabled = query.page === 1;
      const next = button(t.next, () => go(query.page + 1));
      next.disabled = query.page === last;
      pages.append(previous, el('span', '', numberFormat(query.page) + ' / ' + numberFormat(last)), next);
    }
  }

  let inflight: AbortController | undefined;
  async function reload(page = 1) {
    inflight?.abort();
    const { signal } = (inflight = new AbortController());
    query.page = page;
    query.q = search.value.trim();
    content.setAttribute('aria-busy', 'true');
    if (!items.childElementCount) status.textContent = t.loading;
    try {
      const result = await bookmarks.list(query, signal);
      if (signal.aborted) return;
      if (page > 1 && !result.items.length)
        return void reload(Math.max(1, Math.ceil(result.total / pageSize)));
      if (!kid) showFolders(result);
      showItems(result);
    } catch {
      if (!signal.aborted)
        status.replaceChildren(
          t.bookmarkError,
          button(t.retry, () => reload(page), 'button-link'),
        );
    } finally {
      if (!signal.aborted) content.setAttribute('aria-busy', 'false');
    }
  }
  void reload();
}
