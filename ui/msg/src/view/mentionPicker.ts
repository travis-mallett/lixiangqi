import { h, type Attrs, type VNode } from 'snabbdom';

import { usernameCharacters, usernameSearchPattern } from 'lib/username';
import { fetchUsers } from 'lib/view/userComplete';

import type MsgCtrl from '../ctrl';

const beforeCaret = new RegExp(`(?:^|[^\\w@#/\\[])@([${usernameCharacters}]{0,30})$`, 'u');
const afterCaret = new RegExp(`^[${usernameCharacters}]*`, 'u');

function mentionAt(input: HTMLTextAreaElement) {
  const caret = input.selectionStart;
  if (caret !== input.selectionEnd) return;
  const term = beforeCaret.exec(input.value.slice(0, caret))?.[1];
  if (term === undefined) return;
  return {
    term,
    start: caret - term.length - 1,
    end: caret + afterCaret.exec(input.value.slice(caret))![0].length,
  };
}

export class MentionPicker {
  private input?: HTMLTextAreaElement;
  private token?: ReturnType<typeof mentionAt>;
  private timer?: Timeout;
  private names: string[] = [];
  private selected = 0;

  constructor(private readonly ctrl: MsgCtrl) {}

  reset() {
    clearTimeout(this.timer);
    this.input = undefined;
    this.token = undefined;
    this.names = [];
    this.selected = 0;
  }

  close() {
    if (!this.input) return;
    this.reset();
    this.ctrl.redraw();
  }

  update(input: HTMLTextAreaElement, redraw = true) {
    const convo = this.ctrl.data.convo;
    const token = convo?.user.group && mentionAt(input);
    this.reset();
    if (convo && token) {
      this.input = input;
      this.token = token;
      const prefix = token.term.toLowerCase();
      const local = this.ctrl.global
        ? convo.msgs.map(msg => msg.welcomeUser ?? msg.user)
        : (convo.members ?? []).map(user => user.name);
      const candidates = new Map<string, string>();
      const add = (names: string[]) => {
        for (const name of names) {
          const id = name.toLowerCase();
          if (id !== this.ctrl.data.me.id && id.startsWith(prefix)) candidates.set(id, name);
        }
        this.names = [...candidates.values()];
      };
      add(local);
      if (this.ctrl.global && usernameSearchPattern.test(prefix))
        this.timer = setTimeout(async () => {
          const result = await fetchUsers(prefix, {}).catch(() => undefined);
          if (this.token !== token || !result) return;
          add(result.result.map(u => u.name));
          this.ctrl.redraw();
        }, 180);
    }
    if (redraw) this.ctrl.redraw();
  }

  get aria(): Attrs {
    return this.names.length
      ? { 'aria-controls': 'msg-mentions', 'aria-activedescendant': 'msg-mention-' + this.selected }
      : {};
  }

  private choose(name: string) {
    const input = this.input;
    const token = input && mentionAt(input);
    if (!input || !token || token.start !== this.token?.start || token.term !== this.token.term)
      return this.close();
    const suffix = input.value.slice(token.end);
    const replacement = '@' + name + (suffix && /^[\s.,!?，。！？]/u.test(suffix) ? '' : ' ');
    if (input.value.length - token.end + token.start + replacement.length > input.maxLength) return;
    input.setRangeText(replacement, token.start, token.end, 'end');
    this.reset();
    this.ctrl.updateDraft(input.value);
    input.focus();
  }

  keydown(event: KeyboardEvent) {
    if (!this.input || event.isComposing) return false;
    if (event.key === 'Escape') this.close();
    else if (!this.names.length || event.shiftKey) return false;
    else if (event.key === 'Enter' || event.key === 'Tab') this.choose(this.names[this.selected]);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      this.selected =
        (this.selected + (event.key === 'ArrowUp' ? -1 : 1) + this.names.length) % this.names.length;
      this.ctrl.redraw();
      this.input
        .closest('.msg-composer')
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: 'nearest' });
    } else return false;
    event.preventDefault();
    return true;
  }

  view(): VNode | undefined {
    if (!this.names.length) return;
    return h(
      'div.msg-mentions',
      { attrs: { id: 'msg-mentions', role: 'listbox', 'aria-label': i18n.site.players } },
      this.names.map((name, i) =>
        h(
          'button',
          {
            key: name,
            attrs: {
              id: 'msg-mention-' + i,
              role: 'option',
              'aria-selected': String(i === this.selected),
              tabindex: -1,
              type: 'button',
            },
            on: { mousedown: e => e.preventDefault(), click: () => this.choose(name) },
          },
          '@' + name,
        ),
      ),
    );
  }
}
