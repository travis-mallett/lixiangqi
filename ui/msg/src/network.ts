import { chatPath, globalChatId } from 'lib/inboxUrl';
import { pubsub } from 'lib/pubsub';
import { json, form } from 'lib/xhr';

import type MsgCtrl from './ctrl';
import type { MsgData, Contact, Cursor, User, Msg, Convo, RealNames, SearchResult } from './interfaces';

export const watchGlobal = () =>
  fetch('/inbox/public/watch', { method: 'POST', headers: { 'X-Requested-With': 'XMLHttpRequest' } }).catch(
    () => {},
  );

export async function loadConvo(userId: string, compact = false): Promise<MsgData> {
  const d = await json(chatPath(userId) + (compact ? '?compact=1' : ''));
  return upgradeData(d);
}

export async function conversation(userId: string, before?: Cursor, compact = false) {
  const params = new URLSearchParams({ view: 'conversation' });
  if (compact) params.set('compact', '1');
  if (before) {
    params.set('before', String(before.before));
    params.set('cursor', before.id);
  }
  const data = await json(chatPath(userId) + '?' + params);
  return { convo: upgradeConvo(data.convo), names: data.names as RealNames | undefined };
}

export async function loadContacts(): Promise<MsgData> {
  const d = await json(`/inbox`);
  return upgradeData(d);
}

export async function loadMoreContacts(cursor: Cursor) {
  const params = new URLSearchParams({ before: String(cursor.before), cursor: cursor.id });
  const d = await json('/inbox?' + params);
  return { contacts: d.contacts.map(upgradeContact) as Contact[], next: d.contactsNext as Cursor | null };
}

export async function search(q: string): Promise<SearchResult> {
  const res = await json(`/inbox/search?q=${encodeURIComponent(q)}`);
  return {
    ...res,
    friends: res.friends.map(upgradeUser),
    users: res.users.map(upgradeUser),
    contacts: res.contacts.map(upgradeContact),
  } as SearchResult;
}

export async function original(chat: string, id: string): Promise<Msg[]> {
  const data = await json(
    '/inbox/history/' + encodeURIComponent(chat) + '?' + new URLSearchParams({ around: id }),
  );
  return data.msgs.map(upgradeMsg);
}

export function block(u: string) {
  return json(`/api/rel/block/${u}?mini=1`, { method: 'post' });
}

export function unblock(u: string) {
  return json(`/api/rel/unblock/${u}?mini=1`, { method: 'post' });
}

export async function del(u: string): Promise<MsgData> {
  const d = await json(chatPath(u), { method: 'delete' });
  return upgradeData(d);
}

export function report(name: string, msg: Msg): Promise<any> {
  return json('/report/flag', {
    method: 'post',
    body: form({
      username: name,
      item: msg.id,
      revision: msg.revision,
      text: '',
      block: true,
      resource: 'msg',
    }),
  });
}

export async function post(
  dest: string,
  text: string,
  nonce: string,
  replyTo?: string,
  forwardId?: string,
  forwardUser?: string,
  attachments?: string[],
  card?: Msg['card'],
  boards?: Msg['boardSubmission'],
): Promise<Msg> {
  const data = await json(chatPath(dest), {
    method: 'post',
    body: form({
      text,
      nonce,
      replyTo,
      forwardId,
      forwardUser,
      attachments: attachments?.join(','),
      card: boards ? JSON.stringify({ boards }) : card && JSON.stringify(card),
    }),
  });
  return upgradeMsg(data.msg);
}

export function acknowledge(dest: string, ids: string[], read: boolean) {
  return json(`${chatPath(dest)}/receipt`, {
    method: 'post',
    body: form({ ids: ids.join(','), read }),
  });
}

export function typing(dest: string, active = true) {
  return json(`${chatPath(dest)}/typing`, { method: 'post', body: form({ active }) });
}

export async function messageAction(
  dest: string,
  msg: Msg,
  action: string,
  value = '',
  attachments?: string[],
): Promise<Msg> {
  const data = await json(`${chatPath(dest)}/messages/${encodeURIComponent(msg.id)}`, {
    method: 'post',
    body: form({
      action,
      value,
      revision: msg.revision,
      attachments: attachments?.join(','),
      replaceAttachments: attachments !== undefined,
    }),
  });
  return upgradeMsg(data.msg);
}

export function websocketHandler(ctrl: MsgCtrl) {
  pubsub.on('socket.in.msgInbox', e => {
    if (e.organization) {
      ctrl.mailbox.setOrganization(e.organization as import('./interfaces').Organization);
      void ctrl.mailbox.loadCollection(false, true);
      ctrl.redraw();
    } else {
      if (e.user === ctrl.data.convo?.user.id) void ctrl.openConvo(e.user, true);
      void ctrl.refreshContacts();
    }
  });
  pubsub.on('socket.in.msgChanged', event =>
    ctrl.receiveChange(event.user, upgradeMsg(event.msg), event.kind),
  );
  pubsub.on('socket.in.msgMediaRevoked', ({ user }) => {
    for (const [peer, convo] of ctrl.conversations)
      if (user === ctrl.data.me.id || user === peer) {
        for (const m of [...convo.msgs, ...convo.pinned]) m.attachments = [];
      }
    ctrl.revokeMedia(user);
    if (user === ctrl.data.me.id || user === ctrl.data.convo?.user.id) {
      ctrl.redraw();
      if (ctrl.data.convo) void ctrl.openConvo(ctrl.data.convo.user.id, true);
    }
  });
  pubsub.on('socket.in.msgReceipt', ctrl.receiveReceipt);
  pubsub.on('socket.in.msgRemoved', event => ctrl.removeMessage(event.user, event.id));
  pubsub.on('socket.in.msgThreadRemoved', event => ctrl.removeThread(event.user));
  pubsub.on('socket.in.msgTyping', event => ctrl.receiveTyping(event.user, !event.active, event.sender));
  pubsub.on('socket.in.msgType', ctrl.receiveTyping);
  pubsub.on('socket.in.blockedBy', ctrl.changeBlockBy);
  pubsub.on('socket.in.unblockedBy', ctrl.changeBlockBy);

  let connected = true;
  pubsub.on('socket.close', () => {
    connected = false;
    ctrl.redraw();
  });
  pubsub.on('socket.open', () => {
    // The inbox HTML predates this stream. The embedded card fetches its own snapshot on demand.
    if (!ctrl.compact || !connected) {
      connected = true;
      ctrl.onReconnect();
    }
  });
  // A late-loaded inbox module may have missed the first open. Wait until its view is mounted.
  if (!ctrl.compact && pubsub.past('socket.hasConnected')) queueMicrotask(ctrl.onReconnect);

  return () => connected;
}

// the upgrade functions convert incoming timestamps into JS dates
export function upgradeData(d: any): MsgData {
  return {
    ...d,
    convo: d.convo && upgradeConvo(d.convo),
    contacts: d.contacts.map(upgradeContact),
  };
}
export function upgradeMsg(m: any): Msg {
  return {
    ...m,
    date: new Date(m.date),
    revision: m.revision ?? 0,
    history: (m.history ?? []).map((v: any) => ({ ...v, date: new Date(v.date) })),
    reactions: m.reactions ?? [],
    ...Object.fromEntries(
      ['editedAt', 'deliveredAt', 'readAt', 'deletedAt', 'pinnedAt', 'canEditUntil', 'canDeleteUntil'].map(
        k => [k, m[k] ? new Date(m[k]) : undefined],
      ),
    ),
  };
}
export function upgradeUser(u: any): User {
  return {
    ...u,
    id: u.id || u.name.toLowerCase(),
    name: u.id === globalChatId ? i18n.inbox.globalChat : u.name,
  };
}
export function upgradeContact(c: any): Contact {
  return {
    ...c,
    user: upgradeUser(c.user),
    lastMsg: upgradeMsg(c.lastMsg),
  };
}
export function upgradeConvo(c: any): Convo {
  return {
    ...c,
    user: upgradeUser(c.user),
    members: c.members?.map(upgradeUser),
    msgs: c.msgs.map(upgradeMsg),
    pinned: (c.pinned ?? []).map(upgradeMsg),
  };
}
