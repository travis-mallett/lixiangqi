import { h, type VNode } from 'snabbdom';

import { bind } from 'lib/view';

import { boardMessageText } from '../boardContent';
import type MsgCtrl from '../ctrl';
import type { Convo, Msg } from '../interfaces';
import { messageAttachments, messageLinkPreview } from './attachments';
import { messageBoard } from './boards';
import { renderCard } from './cards';
import { authorAvatar, authorName } from './contact';
import { expandLpvs } from './enhance';
import { glyph } from './icons';
import { playerName } from './identity';
import { toolbar, showMenu, showDetails, showForward, showOriginal } from './messageActions';
import { renderText } from './messageText';
import { scroller } from './scroller';
import { messageTimeline, messageTime } from './timeline';
import { welcomeRow } from './welcomeRow';

const presses = new WeakMap<EventTarget, { timer: Timeout; x: number; y: number }>();
function cancelPress(e: Event) {
  const target = e.currentTarget!;
  clearTimeout(presses.get(target)?.timer);
  presses.delete(target);
}

export default function renderMsgs(ctrl: MsgCtrl, convo: Convo): VNode {
  const results =
    ctrl.mailbox.mode === 'media' || (ctrl.mailbox.mode === 'search' && !!ctrl.mailbox.filter.trim());
  return h(
    'div.msg-app__convo__msgs',
    {
      on: { scroll: ctrl.setRead },
      hook: { insert: setupMsgs(true), postpatch: setupMsgs(false), destroy: scroller.destroy },
    },
    [
      h('div.msg-app__convo__msgs__init'),
      h('div.msg-app__convo__msgs__content', [
        (results ? ctrl.mailbox.next : ctrl.canGetMoreSince)
          ? h(
              'button.msg-app__convo__msgs__more.button.button-empty',
              {
                key: 'more',
                attrs: { type: 'button' },
                hook: bind('click', _ => {
                  scroller.setMarker();
                  if (results) ctrl.mailbox.findMessages(ctrl.mailbox.filter, true);
                  else ctrl.getMore();
                }),
              },
              i18n.inbox.older,
            )
          : null,
        ...messageTimeline(results ? (ctrl.mailbox.history ?? []) : convo.msgs, msg => renderMsg(ctrl, msg)),
        results && ctrl.mailbox.history?.length === 0
          ? h('p.msg-empty', { attrs: { role: 'status' } }, i18n.inbox.noResults)
          : null,
        ctrl.typing
          ? h(
              'div.msg-typing',
              { attrs: { role: 'status', 'aria-label': i18n.inbox.typing(ctrl.typingNames) } },
              [h('i'), h('i'), h('i')],
            )
          : null,
      ]),
    ],
  );
}

function renderMsg(ctrl: MsgCtrl, msg: Msg) {
  if (msg.welcomeUser) return welcomeRow(msg.id, msg.welcomeUser);
  const boards = msg.deleted ? undefined : msg.card?.boards;
  const text = boardMessageText(msg.text, boards);
  const mine = msg.user === ctrl.data.me.id;
  const trackRead = (el: Element) =>
    ctrl.readVisibility.watch(el, !mine && !msg.readAt && !msg.pending && !msg.deleted ? msg : undefined);
  const author = mine
    ? ctrl.data.me
    : (ctrl.data.convo?.members?.find(u => u.id === msg.user) ?? ctrl.data.convo?.user);
  const user = author?.id === msg.user ? author : { id: msg.user, name: msg.user, online: false };
  const sender = ctrl.data.names[msg.user] ?? user.name;
  const status =
    msg.pending === 'failed'
      ? i18n.inbox.failed
      : msg.pending
        ? i18n.inbox.sending
        : msg.readAt
          ? i18n.inbox.read
          : msg.deliveredAt
            ? i18n.inbox.delivered
            : i18n.inbox.sent;
  function renderMedia() {
    const context = { msg, sender, forward: () => void showForward(ctrl, [msg]) };
    const selecting = ctrl.mailbox.selecting || ctrl.selected.size > 0;
    return msg.card?.preview
      ? messageLinkPreview(context, selecting)
      : messageAttachments(context, selecting);
  }

  return h(
    'article.msg-row',
    {
      key: msg.id,
      class: { mine, their: !mine, selected: ctrl.selected.has(msg.id) },
      attrs: { 'data-message-id': msg.id, tabindex: 0 },
      hook: {
        insert: v => trackRead(v.elm as Element),
        postpatch: (_, v) => trackRead(v.elm as Element),
        destroy: v => ctrl.readVisibility.remove(v.elm as Element),
      },
      on: {
        contextmenu: e => {
          e.preventDefault();
          void showMenu(ctrl, msg);
        },
        pointerdown: (e: PointerEvent) => {
          cancelPress(e);
          if (e.pointerType === 'touch')
            presses.set(e.currentTarget!, {
              timer: setTimeout(() => showMenu(ctrl, msg), 450),
              x: e.clientX,
              y: e.clientY,
            });
        },
        pointerup: cancelPress,
        pointercancel: cancelPress,
        pointermove: (e: PointerEvent) => {
          const press = presses.get(e.currentTarget!);
          if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) cancelPress(e);
        },
        click: e => {
          if (ctrl.mailbox.selecting || ctrl.selected.size) {
            e.preventDefault();
            ctrl.toggleSelect(msg);
          }
        },
        keydown: (e: KeyboardEvent) => {
          if (e.key === 'F10' && e.shiftKey) {
            e.preventDefault();
            void showMenu(ctrl, msg);
          }
        },
      },
    },
    [
      ctrl.mailbox.selecting || ctrl.selected.size
        ? h('input.msg-select', {
            attrs: { type: 'checkbox', checked: ctrl.selected.has(msg.id), 'aria-label': i18n.inbox.select },
            on: { click: e => e.stopPropagation(), change: () => ctrl.toggleSelect(msg) },
          })
        : null,
      !mine && ctrl.data.convo?.user.group ? authorAvatar(user) : undefined,
      h('div.msg-bubble-wrap', [
        h('div.msg-bubble', { class: { deleted: !!msg.deleted } }, [
          !mine && ctrl.data.convo?.user.group ? authorName(user, ctrl.data.names[msg.user]) : undefined,
          msg.forwarded && !msg.deleted
            ? h('small.msg-forwarded', [glyph('forward'), i18n.inbox.forwarded])
            : null,
          msg.reply && !msg.deleted
            ? h(
                'button.msg-quote',
                {
                  on: {
                    click: () => void showOriginal(ctrl, msg.reply!.id),
                  },
                },
                [
                  h('strong', [playerName(msg.reply.user)]),
                  h('span', msg.reply.text || i18n.site.mediaFiles),
                ],
              )
            : null,
          !msg.deleted && (msg.card?.preview || (!msg.pending && msg.attachments?.length))
            ? renderMedia()
            : null,
          h('div.msg-body', { class: { 'has-board': !!boards?.length } }, [
            renderCard(ctrl, msg),
            msg.deleted
              ? h('t', i18n.inbox.deleted)
              : text && !msg.card?.poll && !msg.card?.contact
                ? renderText(text, !ctrl.data.convo?.user.group)
                : null,
            ...(boards?.map((board, index) => messageBoard(board, msg.id + '-' + index)) ?? []),
            h('div.msg-meta', [
              msg.pinnedAt ? glyph('pin') : null,
              msg.editedAt && !msg.deleted
                ? h(
                    'button.msg-edited',
                    {
                      on: {
                        click: e => {
                          e.stopPropagation();
                          void showDetails(ctrl, msg, true);
                        },
                      },
                    },
                    i18n.inbox.edited,
                  )
                : null,
              messageTime(msg.date),
              mine && !msg.deleted
                ? h(
                    'span.msg-receipt',
                    {
                      class: { read: !!msg.readAt, delivered: !!msg.deliveredAt },
                      attrs: { title: status, 'aria-label': status },
                    },
                    [
                      msg.pending
                        ? glyph(msg.pending === 'failed' ? 'failed' : 'clock')
                        : glyph(msg.readAt ? 'read' : msg.deliveredAt ? 'delivered' : 'sent'),
                    ],
                  )
                : null,
            ]),
          ]),
        ]),
        msg.pending === 'failed'
          ? h('button.msg-send-failed', { on: { click: () => ctrl.retry(msg) } }, i18n.inbox.failed)
          : null,
        msg.reactions.length && !msg.deleted
          ? h(
              'div.msg-reactions',
              [...new Set(msg.reactions.map(r => r.emoji))].map(emoji => {
                const users = msg.reactions.filter(r => r.emoji === emoji).map(r => r.user);
                return h(
                  'button',
                  {
                    class: { mine: users.includes(ctrl.data.me.id) },
                    attrs: {
                      title: users.join(', '),
                      'aria-label': `${i18n.inbox.reactions} ${emoji}`,
                    },
                    on: {
                      click: e => {
                        e.stopPropagation();
                        void showMenu(ctrl, msg, true);
                      },
                    },
                  },
                  users.length > 1 ? emoji + ' ' + users.length : emoji,
                );
              }),
            )
          : null,
      ]),
      msg.pending !== 'sending' && !ctrl.mailbox.selecting && !ctrl.selected.size ? toolbar(ctrl, msg) : null,
    ],
  );
}

const setupMsgs = (insert: boolean) => (vnode: VNode) => {
  const el = vnode.elm as HTMLElement;
  if (insert) scroller.init(el);
  expandLpvs(el);
  scroller.toMarker() || scroller.auto();
};
