import { h, type VNode } from 'snabbdom';

import { HttpError, json, ValidationError } from './xhr';

type Surface = 'msg' | 'forum';
type State = 'local' | 'uploading' | 'checking' | 'ready' | 'blocked' | 'retry';
type Item = {
  file: File;
  state: State;
  id?: string;
  preview?: string;
  generation: number;
  reviewable?: boolean;
  retained?: boolean;
  size?: number;
  error?: string;
};
type Policy = { enabled: boolean; maxCount: number; maxBytes: number; maxPhotoBytes?: number };
const accepted = '.jpg,.jpeg,.png,.webp,.txt,.pgn';

export function submissionError(error: unknown): string {
  const code = error instanceof Error ? error.message : '';
  if (code === 'unsafeLink') return i18n.site.mediaUnsafeLink;
  if (code === 'privateTextOnly') return i18n.site.mediaTextOnly;
  return i18n.site.mediaUnsent;
}

function retainedItem(id: string): Item {
  return { id, file: new File([], i18n.site.mediaFiles), generation: 0, state: 'ready', retained: true };
}

export class AttachmentDraft {
  readonly items: Item[] = [];
  nonce: string = window.crypto.randomUUID();
  private policy?: Policy;
  private readonly base: string;
  private root?: HTMLElement;
  private redraw?: () => void;
  private abort?: AbortController;
  private next?: ReturnType<typeof setTimeout>;
  private editing?: Item;
  private settle?: () => void;
  private pickPhotos?: () => void;
  private warning = '';
  private readonly viewKey = window.crypto.randomUUID();
  constructor(
    readonly surface: Surface,
    readonly dest: string,
    published: string[] = [],
    private readonly editPhoto?: (file: File, signal: AbortSignal) => Promise<File | undefined>,
    private readonly pickerIcon?: (name: 'plus' | 'photo' | 'file' | 'contact' | 'poll') => HTMLElement,
    private readonly compose?: (type: 'poll' | 'contact') => void,
    private readonly takeFile?: (file: File) => boolean,
  ) {
    this.items.push(...published.map(retainedItem));
    this.base = '/attachment/' + surface + '/' + encodeURIComponent(dest);
  }
  private get overLimit(): boolean {
    return !!this.policy?.enabled && this.items.length > this.policy.maxCount;
  }
  get ready(): boolean {
    return (
      !this.editing && !this.overLimit && this.items.every(i => i.state === 'ready' || i.state === 'local')
    );
  }
  async prepare(): Promise<boolean> {
    const selected = this.items.slice();
    const local = selected.filter(i => i.state === 'local');
    if (!local.length) return this.ready;
    for (const i of local) {
      if (!this.root || !this.items.includes(i)) return false;
      await this.upload(i);
    }
    if (this.root && selected.some(i => i.state === 'checking')) {
      await new Promise<void>(resolve => {
        this.settle = () => {
          if (
            this.root &&
            selected.every(i => this.items.includes(i)) &&
            selected.some(i => i.state === 'checking')
          )
            return;
          this.settle = undefined;
          resolve();
        };
        this.settle();
      });
    }
    return (
      !!this.root &&
      this.items.length === selected.length &&
      selected.every(i => this.items.includes(i) && i.state === 'ready')
    );
  }
  get ids(): string[] {
    return this.items.flatMap(i => (i.id ? [i.id] : []));
  }
  get active(): boolean {
    return this.items.length > 0;
  }

  view(field: string, changed: () => void): VNode {
    return h('div.attachment-draft', {
      key: this.viewKey,
      hook: {
        insert: v => {
          void this.mount(
            v.elm as HTMLElement,
            (v.elm as HTMLElement).parentElement!.querySelector(field),
            changed,
          );
        },
        destroy: () => this.unmount(),
      },
    });
  }

  async mount(root: HTMLElement, field: HTMLElement | null, changed: () => void): Promise<void> {
    this.unmount();
    this.root = root;
    this.redraw = changed;
    const abort = (this.abort = new AbortController());
    const { signal } = abort;
    try {
      this.policy = await json<Policy>(this.base + '/policy', { signal });
    } catch {
      if (signal.aborted || !this.compose) return;
      this.policy = { enabled: false, maxCount: 0, maxBytes: 0 };
    }
    if ((!this.policy.enabled && !this.compose) || signal.aborted) return;
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.className = 'attachment-plus button button-empty';
    plus.append(this.pickerIcon?.('plus') ?? '+');
    plus.setAttribute('aria-label', i18n.site.attachMedia);
    plus.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div');
    menu.className = 'attachment-menu';
    menu.hidden = true;
    plus.setAttribute('aria-haspopup', 'menu');
    menu.setAttribute('role', 'menu');
    const close = () => {
      menu.hidden = true;
      plus.setAttribute('aria-expanded', 'false');
      plus.focus();
    };
    plus.onclick = () => {
      menu.hidden = !menu.hidden;
      plus.setAttribute('aria-expanded', String(!menu.hidden));
      if (!menu.hidden) menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    };
    menu.onkeydown = e => {
      const buttons = Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const pos = buttons.indexOf(document.activeElement as HTMLButtonElement);
      switch (e.key) {
        case 'Escape':
          close();
          break;
        case 'ArrowDown':
          buttons[(pos + 1) % buttons.length]?.focus();
          break;
        case 'ArrowUp':
          buttons[(pos + buttons.length - 1) % buttons.length]?.focus();
          break;
        case 'Home':
          buttons[0]?.focus();
          break;
        case 'End':
          buttons[buttons.length - 1]?.focus();
          break;
        case 'Tab':
          close();
          return;
        default:
          return;
      }
      e.preventDefault();
      e.stopPropagation();
    };
    const pick = (label: string, accept: string, camera = false) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept;
      input.multiple = !camera;
      input.hidden = true;
      if (camera) input.setAttribute('capture', 'environment');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = this.surface === 'msg' ? 'msg-picker-row' : 'button button-empty';
      if (this.surface === 'msg') button.setAttribute('role', 'menuitem');
      button.disabled = !this.policy?.enabled && !(this.takeFile && !accept.startsWith('image/'));
      if (this.pickerIcon)
        button.append(this.pickerIcon(accept.startsWith('image/') ? 'photo' : 'file'), ' ');
      button.append(label);
      button.onclick = () => {
        input.click();
        close();
      };
      input.onchange = () => {
        this.add(Array.from(input.files ?? []));
        input.value = '';
      };
      if (accept.startsWith('image/')) this.pickPhotos = () => input.click();
      menu.append(button, input);
    };
    pick(
      this.surface === 'msg' ? i18n.inbox.photosAndVideos : i18n.site.mediaPhotos,
      this.surface === 'msg' ? 'image/*,video/*' : 'image/png,image/jpeg,image/webp',
    );
    if (!this.policy.enabled && this.takeFile) pick(i18n.inbox.file + ' (.pgn, .fen)', '.pgn,.fen');
    else
      pick(
        this.surface === 'msg' ? i18n.inbox.file : i18n.site.mediaFiles,
        this.surface === 'msg' ? '' : accepted,
      );
    if (this.compose)
      for (const type of ['poll', 'contact'] as const) {
        const entry = document.createElement('button');
        entry.type = 'button';
        entry.className = 'msg-picker-row';
        entry.setAttribute('role', 'menuitem');
        if (this.pickerIcon) entry.append(this.pickerIcon(type));
        entry.append(i18n.inbox[type]);
        entry.onclick = () => {
          close();
          this.compose?.(type);
        };
        menu.append(entry);
      }
    if (this.surface === 'forum' && window.matchMedia('(pointer: coarse)').matches)
      pick(i18n.site.mediaCamera, 'image/*', true);
    const list = document.createElement('div');
    list.className = 'attachment-items';
    list.setAttribute('aria-live', 'polite');
    root.replaceChildren(plus, menu, list);
    document.addEventListener(
      'pointerdown',
      e => {
        if (!menu.hidden && !menu.contains(e.target as Node) && !plus.contains(e.target as Node)) close();
      },
      { signal },
    );
    field?.addEventListener(
      'paste',
      e => {
        const data = e.clipboardData;
        const files = Array.from(data?.files ?? []);
        if (!files.length)
          for (const item of Array.from(data?.items ?? [])) {
            const file = item.kind === 'file' && item.getAsFile();
            if (file) files.push(file);
          }
        if (files.length) {
          e.preventDefault();
          this.add(files);
        }
      },
      { signal },
    );
    const drop = field?.parentElement ?? root;
    drop.addEventListener(
      'dragover',
      e => {
        if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
      },
      { signal },
    );
    drop.addEventListener(
      'drop',
      e => {
        const files = Array.from(e.dataTransfer?.files ?? []);
        if (files.length) {
          e.preventDefault();
          this.add(files);
        }
      },
      { signal },
    );
    this.render();
    this.poll();
    for (const item of this.items) if (item.retained) this.loadMetadata(item, signal);
  }

  private itemUrl(id: string) {
    return '/attachment/' + this.surface + '/item/' + id;
  }

  private loadMetadata(item: Item, signal: AbortSignal) {
    const url = this.itemUrl(item.id!);
    void json<{ name: string; size: number; mime: string }>(url + '?meta=1', { signal })
      .then(meta => {
        if (signal.aborted || !this.items.includes(item)) return;
        item.file = new File([], meta.name);
        item.size = meta.size;
        if (meta.mime === 'image/webp') item.preview = url;
        this.render();
      })
      .catch(() => {});
  }

  // Keep local additions and explicit removals across an edit acknowledgement.
  // An upload that is now published must no longer be deleted as an abandoned draft.
  rebaseRetained(previous: string[], published: string[]): void {
    const retained: Item[] = [];
    for (const id of published) {
      const existing = this.items.find(item => item.id === id);
      if (existing) {
        if (!existing.retained && existing.preview) {
          URL.revokeObjectURL(existing.preview);
          existing.preview = this.itemUrl(id);
        }
        existing.retained = true;
        retained.push(existing);
      } else if (!previous.includes(id)) {
        const item = retainedItem(id);
        retained.push(item);
        if (this.abort && this.policy?.enabled) this.loadMetadata(item, this.abort.signal);
      }
    }
    const additions = this.items.filter(item => !item.retained);
    this.items.splice(0, this.items.length, ...retained, ...additions);
    this.render();
  }

  stagePreview(file: File): void {
    if (!this.active && this.policy?.enabled) this.add([file]);
  }
  discardPreview(file: File): void {
    const item = this.items.find(i => i.file === file);
    if (!item) return;
    ++item.generation;
    if (item.id && !item.retained) void this.action(item.id, 'remove');
    if (item.preview && !item.retained) URL.revokeObjectURL(item.preview);
    this.items.splice(this.items.indexOf(item), 1);
    this.render();
  }
  private add(files: File[]) {
    if (this.takeFile) files = files.filter(file => !this.takeFile!(file));
    if (!this.policy || (!this.policy.enabled && !this.takeFile)) return;
    // The board importer works without media permission. Rejected selections
    // must still block a caption-only send, even when the policy request failed.
    const limit = this.policy.enabled ? this.policy.maxCount : Math.max(1, this.policy.maxCount);
    for (const file of files) {
      if (this.items.length >= limit) {
        this.warning = i18n.site.mediaLimit;
        break;
      }
      const error = this.policy.enabled ? this.fileError(file) : 'boardFilesOnly';
      const item: Item = { file, generation: 0, state: error ? 'blocked' : 'uploading', error };
      if (
        !error &&
        (/^image\/(jpeg|png|webp|avif|bmp)$/.test(file.type) ||
          /\.(jpe?g|webp|png|avif|bmp)$/i.test(file.name))
      )
        item.preview = URL.createObjectURL(file);
      this.items.push(item);
      if (!error && this.surface === 'msg' && this.editPhoto) item.state = 'local';
      else if (!error) void this.upload(item);
    }
    this.render();
  }

  private fileError(file: File): string | undefined {
    if (file.size > (this.policy!.maxPhotoBytes ?? this.policy!.maxBytes)) return 'uploadTooLarge';
    if (!file.size || (this.surface === 'forum' && !/\.(?:jpe?g|png|webp|txt|pgn)$/i.test(file.name)))
      return 'unsupportedFile';
    return undefined;
  }

  private async upload(i: Item) {
    const serial = ++i.generation;
    i.state = 'uploading';
    i.error = undefined;
    this.render();
    try {
      const s = await json<{ id: string; state: State }>(this.base + '/upload', {
        method: 'POST',
        body: i.file,
        signal: AbortSignal.timeout(120000),
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Attachment-Name': encodeURIComponent(i.file.name),
        },
      });
      if (serial !== i.generation) {
        void this.action(s.id, 'remove');
        return;
      }
      i.id = s.id;
      i.state = s.state;
    } catch (e) {
      if (serial === i.generation) {
        if (e instanceof ValidationError) i.error = e.message;
        if (e instanceof HttpError) {
          if (e.status === 413) i.error = 'serverTooLarge';
          if (e.status === 429) i.error = 'rateLimited';
          if (e.status === 403) i.error = 'attachmentsUnavailable';
        }
        i.state = i.error && !['scannerUnavailable', 'rateLimited'].includes(i.error) ? 'blocked' : 'retry';
      }
    }
    this.render();
    this.poll();
  }

  private action(id: string, action: string) {
    return fetch(this.base + '/draft/' + id + '?action=' + action, {
      method: 'POST',
      credentials: 'same-origin',
    })
      .then(r => r.ok)
      .catch(() => false);
  }

  private poll() {
    if (this.next || !this.root || !this.items.some(i => i.state === 'checking')) return;
    this.next = setTimeout(async () => {
      await Promise.all(
        this.items
          .filter(i => i.id && i.state === 'checking')
          .map(async i => {
            try {
              const status = await json<{ state: State; reviewable?: boolean; error?: string }>(
                this.base + '/draft/' + i.id,
                { signal: AbortSignal.timeout(15000) },
              );
              i.state = status.state;
              i.reviewable = status.reviewable;
              i.error = status.error;
            } catch {
              i.state = 'retry';
            }
          }),
      );
      this.next = undefined;
      this.render();
      this.poll();
    }, 1200);
  }

  private render() {
    this.settle?.();
    const list = this.root?.querySelector('.attachment-items');
    if (!list) return;
    const focus = list.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.action
      : undefined;
    list.replaceChildren();
    const strip = this.surface === 'msg' ? document.createElement('div') : list;
    if (strip !== list) strip.className = 'attachment-strip';
    this.items.forEach((i, index) => {
      const row = document.createElement('div');
      row.className = 'attachment-item';
      const failed = i.state === 'blocked' || i.state === 'retry';
      const tile = !!i.preview && this.surface === 'msg' && !failed;
      if (failed) row.classList.add('attachment-failed');
      if (tile) row.classList.add('photo-tile');
      if (i.preview) {
        const img = document.createElement('img');
        img.alt = tile ? i.file.name : '';
        img.src = i.preview;
        row.append(img);
      }
      const title = document.createElement('span');
      title.textContent = i.file.name + ' · ' + Math.ceil((i.size ?? i.file.size) / 1024) + ' KiB';
      const state = document.createElement('small');
      state.textContent =
        (failed && this.errorMessage(i.error)) ||
        {
          local: '',
          uploading: i18n.site.mediaUploading,
          checking: i18n.site.mediaChecking,
          ready: i18n.site.mediaReady,
          blocked: i18n.site.mediaBlocked,
          retry: i18n.site.mediaRetry,
        }[i.state];
      if (tile) {
        if (i.state === 'checking' || i.state === 'uploading') row.setAttribute('aria-busy', 'true');
      } else {
        title.append(state);
        row.append(title);
      }
      const button = (name: string, action: string, run: () => void) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'button button-empty';
        el.setAttribute('aria-label', name);
        el.title = name;
        if (tile && action === 'edit') el.className = 'tile-edit';
        else if (tile && action === 'remove') {
          el.className = 'tile-remove';
          el.textContent = '×';
        } else el.textContent = name;
        el.dataset.action = action + index;
        el.onclick = run;
        row.append(el);
      };
      if (this.editPhoto && i.preview && !i.retained && !failed)
        button(i18n.inbox.photoEdit, 'edit', () => void this.edit(i));
      if (i.state === 'retry')
        button(i18n.site.mediaRetryAction, 'retry', async () => {
          if (i.id) {
            if (await this.action(i.id, 'retry')) {
              i.state = 'checking';
              this.render();
              this.poll();
            } else this.pollStatus(i);
          } else void this.upload(i);
        });
      if (i.state === 'blocked' && i.id && i.reviewable)
        button(i18n.site.mediaReview, 'review', async () => {
          if (await this.action(i.id!, 'review')) this.pollStatus(i);
        });
      button(i18n.site.mediaRemove, 'remove', () => {
        ++i.generation;
        if (i.id && !i.retained) void this.action(i.id, 'remove');
        if (i.preview && !i.retained) URL.revokeObjectURL(i.preview);
        this.items.splice(index, 1);
        this.warning = '';
        this.render();
        (this.root?.querySelector('.attachment-plus') as HTMLButtonElement)?.focus();
      });
      (failed ? list : strip).append(row);
    });
    if (
      this.surface === 'msg' &&
      strip.childElementCount &&
      this.items.length < (this.policy?.maxCount ?? 0)
    ) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'tile-add';
      more.setAttribute('aria-label', i18n.site.mediaPhotos);
      more.append(this.pickerIcon?.('plus') ?? '+');
      more.onclick = () => this.pickPhotos?.();
      strip.append(more);
    }
    if (strip !== list && strip.childElementCount) list.append(strip);
    const warning = this.overLimit ? i18n.site.mediaLimit : this.warning;
    if (warning) list.append(document.createTextNode(warning));
    if (focus) list.querySelector<HTMLElement>('[data-action="' + focus + '"]')?.focus();
    this.redraw?.();
  }
  private errorMessage(code?: string): string | undefined {
    const policy = this.policy!;
    switch (code) {
      case 'uploadTooLarge':
      case 'fileTooLarge':
        const label = (bytes: number) => (bytes / 1048576).toLocaleString() + ' MiB';
        if (code === 'uploadTooLarge' && policy.maxPhotoBytes && policy.maxPhotoBytes !== policy.maxBytes)
          return i18n.site.mediaInboxSizeLimits(label(policy.maxPhotoBytes), label(policy.maxBytes));
        return i18n.site.mediaTooLarge(label(policy.maxBytes));
      case 'serverTooLarge':
        return i18n.site.mediaUploadRejectedSize;
      case 'unsupportedFile':
        return i18n.site.mediaUnsupported;
      case 'imageDimensions':
        return i18n.site.mediaResize;
      case 'unsafeLink':
        return i18n.site.mediaUnsafeLink;
      case 'rateLimited':
        return i18n.site.mediaRateLimited;
      case 'boardFilesOnly':
        return i18n.inbox.boardFilesOnly;
      case 'attachmentsUnavailable':
        return i18n.site.mediaUnavailable;
    }
    return undefined;
  }
  private async edit(item: Item) {
    const signal = this.abort?.signal;
    if (!signal || signal.aborted || this.editing) return;
    this.editing = item;
    this.render();
    try {
      const file = await this.editPhoto?.(item.file, signal);
      const index = this.items.indexOf(item);
      if (!file || index < 0 || signal.aborted) return;
      if (file === item.file) return;
      ++item.generation;
      if (item.id && !item.retained) void this.action(item.id, 'remove');
      if (item.preview && !item.retained) URL.revokeObjectURL(item.preview);
      const replacement: Item = { file, generation: 0, preview: URL.createObjectURL(file), state: 'blocked' };
      this.items[index] = replacement;
      replacement.error = this.fileError(file);
      if (!replacement.error) replacement.state = 'local';
    } catch {
      if (!signal.aborted) this.warning = i18n.site.mediaRetry;
    } finally {
      this.editing = undefined;
      this.render();
    }
  }
  private pollStatus(i: Item) {
    i.state = 'checking';
    this.render();
    this.poll();
  }
  accepted(ids: string[]): void {
    for (const item of this.items.filter(i => i.id && ids.includes(i.id))) {
      if (item.preview && !item.retained) URL.revokeObjectURL(item.preview);
      this.items.splice(this.items.indexOf(item), 1);
    }
    this.nonce = window.crypto.randomUUID();
    this.render();
  }
  abandon(): void {
    for (const i of this.items) if (i.id && !i.retained) void this.action(i.id, 'remove');
    this.clear();
    this.unmount();
  }
  clear(): void {
    for (const i of this.items) {
      ++i.generation;
      if (i.preview && !i.retained) URL.revokeObjectURL(i.preview);
    }
    this.items.length = 0;
    this.nonce = window.crypto.randomUUID();
    this.warning = '';
    this.render();
  }
  revoke(): void {
    if (this.policy) this.policy.enabled = false;
    this.root?.replaceChildren();
    this.unmount();
    this.clear();
  }
  unmount(): void {
    this.abort?.abort();
    clearTimeout(this.next);
    this.next = undefined;
    this.root = undefined;
    this.settle?.();
    this.redraw = undefined;
  }
}

export function showForumMedia(root: HTMLElement, id: string): void {
  if (!/^[a-f0-9]{32}$/.test(id)) return;
  const url = '/attachment/forum/item/' + id;
  void json<{ name: string; mime: string; size: number }>(url + '?meta=1')
    .then(meta => {
      if (!root.isConnected) return;
      const link = document.createElement('a');
      link.href = url;
      link.rel = 'noreferrer';
      link.textContent = meta.name;
      if (meta.mime === 'image/webp') {
        const img = document.createElement('img');
        img.src = url;
        img.alt = meta.name;
        img.loading = 'lazy';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button button-empty';
        button.title = i18n.site.mediaOpen;
        button.setAttribute('aria-expanded', 'false');
        button.onclick = () => {
          const expanded = root.classList.toggle('expanded');
          button.setAttribute('aria-expanded', String(expanded));
        };
        button.append(img);
        root.replaceChildren(button);
        return;
      } else {
        link.download = meta.name;
        link.textContent =
          i18n.site.mediaDownload + ' · ' + meta.name + ' (' + Math.ceil(meta.size / 1024) + ' KiB)';
      }
      root.replaceChildren(link);
    })
    .catch(() => root.replaceChildren());
}
