import { confirm, domDialog } from 'lib/view';

import { bookmarks, type Bookmark, type Folder } from './api';
import { button, el } from './dom';

type Action = () => Promise<void>;

export function savedNotice(edit: Action, undo: Action, returnFocus: () => void) {
  const t = i18n.site;
  document.querySelector('.bookmark-notice')?.remove();
  const notice = el('div', 'bookmark-notice', t.bookmarkSaved);
  notice.setAttribute('role', 'status');
  const run = (action: Action) => {
    if (notice.contains(document.activeElement)) returnFocus();
    notice.remove();
    action().catch(() => site.announce({ msg: t.bookmarkError }));
  };
  notice.append(
    button(t.edit, () => run(edit)),
    button(t.bookmarkUndo, () => run(undo)),
  );
  document.body.append(notice);
  let timer: Timeout;
  const pause = () => clearTimeout(timer);
  const start = () => {
    pause();
    if (!notice.contains(document.activeElement)) timer = setTimeout(() => notice.remove(), 5000);
  };
  notice.onpointerenter = pause;
  notice.onpointerleave = start;
  notice.addEventListener('focusin', pause);
  notice.addEventListener('focusout', () => queueMicrotask(start));
  start();
}

async function sheet(
  title: string,
  fields: HTMLElement[],
  save: Action,
  remove?: { label: string; question: string; action: Action },
) {
  const t = i18n.site;
  const error = el('div', 'bookmark-error');
  error.setAttribute('role', 'alert');
  const form = el('form', '', el('h2', '', title), ...fields, error);
  // Nested folder editors share this sheet. Closing one must not strip
  // styles from the still-open bookmark editor.
  await site.asset.loadCssPath('site.bookmarkEditor');
  const dialog = await domDialog({
    class: 'bookmark-editor',
    attrs: { dialog: { 'aria-label': title, class: 'bookmark-sheet' } },
    modal: true,
    append: [{ node: form }],
    actions: {
      selector: 'form',
      event: 'submit',
      listener: event => {
        event.preventDefault();
        void run(save);
      },
    },
  });
  const submit = el('button', 'button button-no-upper', t.save);
  submit.type = 'submit';
  const controls = el('div', 'bookmark-form-actions');
  async function run(action: Action) {
    if (submit.disabled) return;
    submit.disabled = true;
    error.textContent = '';
    try {
      await action();
      dialog.close();
    } catch {
      error.textContent = t.bookmarkError;
    } finally {
      submit.disabled = false;
    }
  }
  if (remove)
    controls.append(
      button(
        remove.label,
        async () => {
          if (await confirm(remove.question, remove.label)) await run(remove.action);
        },
        'bookmark-remove',
      ),
    );
  controls.append(
    button(t.cancel, () => dialog.close('cancel')),
    submit,
  );
  form.append(controls);
  await dialog.show();
}

function textFields(item?: Bookmark, folder?: Folder) {
  const t = i18n.site;
  const name = el('input');
  name.maxLength = item ? 120 : 60;
  name.required = !item;
  // Normalize before native form validation, including submission with Enter.
  if (!item)
    name.oninput = () => {
      if (!name.value.trim()) name.value = '';
    };
  name.value = item?.name || folder?.name || '';
  name.placeholder = item?.title || '';
  name.autocomplete = 'off';
  name.dir = 'auto';
  const notes = el('textarea');
  notes.rows = item ? 4 : 3;
  notes.maxLength = item ? 4000 : 500;
  notes.value = item?.notes || folder?.description || '';
  return {
    name,
    notes,
    fields: [el('label', '', t.name, name), el('label', '', item ? t.notes : t.description, notes)],
  };
}

export async function editFolder(folder: Folder | undefined, changed: (folder?: Folder) => void) {
  const t = i18n.site;
  const { name, notes, fields } = textFields(undefined, folder);
  return sheet(
    folder ? t.bookmarkEditFolder : t.bookmarkNewFolder,
    fields,
    async () => {
      const result = await bookmarks.folder(folder?.id, name.value.trim(), notes.value);
      changed(result.folder);
    },
    folder && {
      label: t.delete,
      question: t.bookmarkDeleteFolderPrompt,
      action: async () => {
        await bookmarks.deleteFolder(folder.id);
        changed();
      },
    },
  );
}

function folderPicker(folders: Folder[], selected: string[], created: () => void) {
  const t = i18n.site;
  const list = el('div', 'bookmark-folder-list');
  const choice = (folder: Folder, checked: boolean) => {
    const input = el('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.value = folder.id;
    const text = el('span', '', folder.name);
    text.dir = 'auto';
    if (folder.description) {
      const detail = el('small', '', folder.description);
      detail.dir = 'auto';
      text.append(detail);
    }
    return el('label', '', input, text);
  };
  for (const folder of folders) list.append(choice(folder, selected.includes(folder.id)));
  const create = button(
    t.bookmarkNewFolder,
    () =>
      editFolder(undefined, folder => {
        if (!folder) return;
        list.prepend(choice(folder, true));
        list.scrollTop = 0;
        created();
      }),
    'button-link',
  );
  const field = el('div', '', el('div', 'bookmark-folder-heading', t.bookmarkFolders, create), list);
  return {
    field,
    values: () => [...list.querySelectorAll<HTMLInputElement>('input:checked')].map(input => input.value),
  };
}

export async function editBookmark(item: Bookmark, folders: Folder[], changed: (removed: boolean) => void) {
  const t = i18n.site;
  document.querySelector('.bookmark-notice')?.remove();
  if (document.body.classList.contains('kid')) {
    if (await confirm(t.bookmarkRemove + ' · ' + item.title, t.bookmarkRemove)) {
      await bookmarks.remove([item.id], item.editedAt);
      changed(true);
    }
    return;
  }
  const { name, notes, fields } = textFields(item);
  const picker = folderPicker(folders, item.folders, () => changed(false));
  const original = el('div', 'bookmark-original', item.title || t.bookmarkUnavailable);
  original.dir = 'auto';
  return sheet(
    t.bookmarkEdit,
    [original, ...fields, picker.field],
    async () => {
      await bookmarks.edit(item, name.value.trim(), notes.value, picker.values());
      changed(false);
    },
    {
      label: t.bookmarkRemove,
      question: t.bookmarkDeletePrompt,
      action: async () => {
        await bookmarks.remove([item.id], item.editedAt);
        changed(true);
      },
    },
  );
}

export async function assignFolders(ids: string[], folders: Folder[], changed: () => void) {
  const t = i18n.site;
  const mode = el('select');
  mode.setAttribute('aria-label', t.bookmarkFolders);
  mode.append(new Option(t.bookmarkAddToFolders, 'add'), new Option(t.bookmarkRemoveFromFolders, 'remove'));
  const picker = folderPicker(folders, [], changed);
  return sheet(t.nbBookmarks(ids.length), [mode, picker.field], async () => {
    const selected = picker.values();
    if (selected.length) {
      await bookmarks.assign(ids, selected, mode.value === 'remove');
      changed();
    }
  });
}
