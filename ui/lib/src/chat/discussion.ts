import { h, thunk, type VNode, type VNodeData } from 'snabbdom';

import { blurIfEscape } from '@/common';
import { pubsub } from '@/pubsub';
import { tempStorage } from '@/storage';
import { enter, alert, onInsert } from '@/view';
import { userLink } from '@/view/userLink';

import { licon } from '../licon';
import * as enhance from '../richText';
import { mentionsUser, userProfileName } from '../username';
import type { ChatCtrl } from './chatCtrl';
import type { Line } from './interfaces';
import { lineAction as modLineAction, flagReport, preventRepeatedEnter } from './moderation';
import { presetView } from './preset';
import * as spam from './spam';

const whisperRegex = /^\/[wW](?:hisper)?\s/;
const scrollState = { pinToBottom: true, lastScrollTop: 0 };
let resizeObserver: ResizeObserver | null = null;

const scrollToBottom = (el: HTMLElement, smooth: boolean): void => {
  if (document.hidden || !smooth) el.scrollTop = el.scrollHeight;
  else if (el.scrollTop + el.clientHeight < el.scrollHeight)
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  scrollState.lastScrollTop = el.scrollTop;
};

export default function (ctrl: ChatCtrl): Array<VNode | undefined> {
  if (!ctrl.chatEnabled()) return [];
  const hasMod = !!ctrl.moderation;
  const lines = selectLines(ctrl);
  const returnTo = ctrl.moderation?.keyboardLine;
  const vnodes = [
    h(
      `ol.mchat__messages.chat-v-${ctrl.vm.domVersion}${hasMod ? '.as-mod' : ''}`,
      {
        attrs: { role: 'log', 'aria-live': 'polite', 'aria-atomic': 'false' },
        hook: {
          ...onInsert(el => {
            const $el = $(el).on('click', 'a.jump', (e: Event) => {
              const ply = (e.target as HTMLElement).getAttribute('data-ply');
              if (ply) pubsub.emit('jump', ply);
            });
            $el.on('click', '.reply', (e: Event) => {
              const el = e.target as HTMLElement;
              const username = userProfileName(
                el.parentElement?.querySelector<HTMLAnchorElement>('.user-link')?.href,
              );
              const input = el.closest('.mchat')?.querySelector<HTMLInputElement>('input.mchat__say');
              if (username && input) prependChatInput(input, `@${username} `);
            });
            if (hasMod) {
              el.addEventListener('keydown', e => {
                if ((e.target as HTMLElement).matches('button.mod')) preventRepeatedEnter(e);
              });
              $el.on('click', 'button.mod', (e: MouseEvent) => {
                const button = e.target as HTMLElement;
                const row = button.parentElement!;
                const mod = ctrl.moderation!;
                // The list can rotate or contain identical messages while the panel is open.
                mod.keyboardLine =
                  e.detail === 0 && button === document.activeElement
                    ? selectLines(ctrl)[Array.from(el.children).indexOf(row)]
                    : undefined;
                mod.open(row);
              });
            } else $el.on('click', '.flag', (e: Event) => flagReport(ctrl, e.target as HTMLElement));

            el.addEventListener('scroll', () => {
              if (el.scrollTop < scrollState.lastScrollTop) scrollState.pinToBottom = false;
              else if (el.scrollTop + el.clientHeight > el.scrollHeight - 10) scrollState.pinToBottom = true;
              scrollState.lastScrollTop = el.scrollTop;
            });

            resizeObserver?.disconnect();
            resizeObserver = new ResizeObserver(() => {
              if (scrollState.pinToBottom) scrollToBottom(el, false);
            });
            resizeObserver.observe(el);
            if (returnTo && ctrl.moderation) {
              ctrl.moderation.keyboardLine = undefined;
              if (document.activeElement === document.body) {
                const trigger =
                  el.children[lines.indexOf(returnTo)]?.querySelector<HTMLButtonElement>('button.mod');
                if (trigger) {
                  trigger.focus();
                  scrollState.pinToBottom = el.scrollTop + el.clientHeight >= el.scrollHeight;
                  return;
                }
                el.closest('.mchat')?.querySelector<HTMLButtonElement>('.mchat__tab.discussion')?.focus();
              }
            }
            requestAnimationFrame(() => scrollToBottom(el, false));
          }),
          postpatch: (_, vnode) => {
            if (scrollState.pinToBottom) scrollToBottom(vnode.elm as HTMLElement, true);
          },
          destroy(_) {
            resizeObserver?.disconnect();
            resizeObserver = null;
          },
        },
      },
      lines.map(line => renderLine(ctrl, line)),
    ),
    renderInput(ctrl, !returnTo),
  ];
  const presets = presetView(ctrl.preset);
  if (presets) vnodes.push(presets);
  return vnodes;
}

function renderInput(ctrl: ChatCtrl, allowFocus: boolean): VNode | undefined {
  if (!ctrl.vm.writeable) return;
  if ((ctrl.data.loginRequired && !ctrl.data.userId) || ctrl.data.restricted)
    return h('input.mchat__say', {
      attrs: { placeholder: i18n.site.loginToChat, disabled: true },
    });
  let placeholder: string;
  if (ctrl.vm.timeout) placeholder = i18n.site.youHaveBeenTimedOut;
  else if (ctrl.opts.blind) placeholder = i18n.site.chatPlaceholder;
  else placeholder = i18n.site.talkInChat;
  return h('input.mchat__say', {
    attrs: {
      placeholder,
      autocomplete: 'off',
      enterkeyhint: 'send',
      maxlength: 140,
      disabled: ctrl.vm.timeout || !ctrl.vm.writeable,
      'aria-label': i18n.site.chatInput,
    },
    hook: onInsert<HTMLInputElement>(el => setupHooks(ctrl, el, allowFocus)),
  });
}

function prependChatInput(chatInput: HTMLInputElement, prefix: string): void {
  if (!chatInput.value.includes(prefix)) chatInput.value = prefix + chatInput.value;
  chatInput.focus();
  chatInput.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
}

let mouchListener: EventListener;

const setupHooks = (ctrl: ChatCtrl, chatEl: HTMLInputElement, allowFocus: boolean) => {
  const inner = tempStorage.make(`chat.input`);
  const storage = {
    get: () => {
      const v = inner.get();
      if (v) {
        try {
          const parsed = JSON.parse(v);
          if (parsed[0] === (ctrl.data.opponentId || '')) {
            return parsed[1] as string;
          }
        } catch {
          console.log(`Could not parse "chat.input" value ${v}`);
        }
      }
      return undefined;
    },
    set: (txt: string) => {
      inner.set(JSON.stringify([ctrl.data.opponentId || '', txt]));
    },
    inner,
  };
  const previousText = storage.get();
  if (previousText) {
    chatEl.value = previousText;
    if (!ctrl.opts.public && previousText.match(whisperRegex)) chatEl.classList.add('whisper');
  }
  if (allowFocus && (previousText || ctrl.vm.autofocus)) chatEl.focus();

  chatEl.addEventListener('keydown', e => {
    blurIfEscape(e);
    enter(target => {
      setTimeout(() => {
        const el = target as HTMLInputElement,
          txt = el.value,
          pub = ctrl.opts.public;

        if (txt === '')
          $('.input-move input').each(function (this: HTMLInputElement) {
            this.focus();
          });
        else {
          if (!ctrl.opts.kobold) spam.selfReport(txt);
          if (pub && spam.hasTeamUrl(txt)) alert(i18n.site.noTeamAdvertisingInChat);
          else {
            scrollState.pinToBottom = true;
            ctrl.post(txt);
          }
          el.value = '';
          storage.inner.remove();
          if (!pub) el.classList.remove('whisper');
        }
      });
    })(e);
  });

  chatEl.addEventListener('input', (e: KeyboardEvent) =>
    setTimeout(() => {
      const el = e.target as HTMLInputElement,
        txt = el.value;

      el.removeAttribute('placeholder');
      if (!ctrl.opts.public) el.classList.toggle('whisper', !!txt.match(whisperRegex));
      storage.set(txt);
    }),
  );

  site.mousetrap.bind(
    'c',
    () => document.querySelector<HTMLInputElement>('input.mchat__say')?.focus(),
    undefined,
    false,
  );

  // Ensure clicks remove chat focus.
  // See https://github.com/lichess-org/lila/pull/5323

  const mouchEvents = ['touchstart', 'mousedown'];

  if (mouchListener)
    mouchEvents.forEach(event => document.body.removeEventListener(event, mouchListener, { capture: true }));

  mouchListener = (e: MouseEvent) => {
    if (!e.shiftKey && e.buttons !== 2 && e.button !== 2 && e.target !== chatEl) chatEl.blur();
  };

  chatEl.onfocus = () =>
    mouchEvents.forEach(event =>
      document.body.addEventListener(event, mouchListener, { passive: true, capture: true }),
    );

  chatEl.onblur = () =>
    mouchEvents.forEach(event => document.body.removeEventListener(event, mouchListener, { capture: true }));
};

const sameLines = (l1: Line, l2: Line) => l1.d && l2.d && l1.u === l2.u;

function selectLines(ctrl: ChatCtrl): Array<Line> {
  const ls: Array<Line> = [];
  let prev: Line | undefined;
  ctrl.data.lines.forEach(line => {
    if (
      !line.d &&
      (!prev || !sameLines(prev, line)) &&
      (!line.r || (line.u || '').toLowerCase() === ctrl.data.userId) &&
      !spam.skip(line.t)
    )
      ls.push(line);
    prev = line;
  });
  return ls;
}

const updateText = (opts?: enhance.EnhanceOpts) => (oldVnode: VNode, vnode: VNode) => {
  if ((vnode.data as VNodeData).lichessChat !== (oldVnode.data as VNodeData).lichessChat)
    (vnode.elm as HTMLElement).innerHTML = enhance.enhance((vnode.data as VNodeData).lichessChat, opts);
};

const processProfileLink = (text: string) =>
  text.replace(/https?:\/\/[^\s<>]+/gu, link => {
    const name = userProfileName(link);
    return name ? '@' + name : link;
  });

function renderText(t: string, opts?: enhance.EnhanceOpts) {
  const processedText = processProfileLink(t);
  if (enhance.isMoreThanText(processedText)) {
    const hook = updateText(opts);
    return h('t', { lichessChat: processedText, hook: { create: hook, update: hook } });
  }
  return h('t', processedText);
}

const userThunk = (name: string, title?: string, patronColor?: PatronColor, flair?: Flair) =>
  userLink({ name, title, patronColor, line: !!patronColor, flair, online: !!patronColor });

const actionIcons = (ctrl: ChatCtrl, line: Line): Array<VNode | null> => {
  if (!ctrl.data.userId || !line.u || ctrl.data.userId === line.u) return [];
  const icons = [];
  if (ctrl.canPostArbitraryText() && !ctrl.data.resourceId.startsWith('game'))
    icons.push(
      h('action.reply', {
        attrs: { 'data-icon': licon.Back, title: i18n.site.reply },
      }),
    );
  icons.push(
    ctrl.moderation
      ? modLineAction(line.u)
      : h('action.flag', {
          attrs: {
            'data-icon': licon.CautionTriangle,
            title: i18n.site.reportChatMessage,
            'data-text': line.t,
          },
        }),
  );
  return icons;
};

function renderLine(ctrl: ChatCtrl, line: Line): VNode {
  const textNode = renderText(line.t, ctrl.opts.enhance);

  if (line.u === 'lichess') return h('li.system', textNode);

  if (line.c) return h('li', [h('span.color', '[' + line.c + ']'), textNode]);

  const userNode = thunk('a', line.u, userThunk, [line.u, line.title, line.pc, line.f]);
  const userId = line.u?.toLowerCase();

  const myUserId = ctrl.data.userId;
  const mentioned = !!myUserId && mentionsUser(line.t, myUserId);

  return h(
    'li',
    {
      class: {
        me: userId === myUserId,
        host: !!(userId && ctrl.data.hostIds?.includes(userId)),
        mentioned,
      },
    },
    [...actionIcons(ctrl, line), userNode, ' ', textNode],
  );
}
