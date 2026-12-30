import { throttle } from 'lib/async';
import { AttachmentDraft, submissionError } from 'lib/attachments';
import { chatPath, globalChatId } from 'lib/inboxUrl';
import { storage, type LichessStorage } from 'lib/storage';
import { ValidationError } from 'lib/xhr';

import { BoardDraft } from './boardDraft';
import { applyReceipt, HistoryReads, newestFirst, redactMedia } from './history';
import type { MsgData, Convo, Msg, Cursor, Receipt, Search, Pane, Redraw } from './interfaces';
import { Mailbox } from './mailbox';
import * as network from './network';
import { PreviewDraft } from './previewDraft';
import { ReadVisibility } from './readVisibility';
import { composeCard } from './view/cards';
import { glyphElement } from './view/icons';
import { MentionPicker } from './view/mentionPicker';
import { editPhoto } from './view/photoEditor';
import { scroller } from './view/scroller';

type SubmittedDraft = { id: string; changed: boolean; confirmed?: Msg };

export default class MsgCtrl {
  readonly mailbox = new Mailbox(this);
  readonly mentions = new MentionPicker(this);
  readonly preview = new PreviewDraft(this);
  search: Search = { input: '' };
  pane: Pane;
  loading = false;
  loadingContacts = false;
  connected = () => true;
  readonly msgsPerPage = 100;
  canGetMoreSince?: Cursor;
  private readonly pageCursors = new Map<string, Cursor | undefined>();
  private readonly fetchingHistory = new Set<string>();
  roomVisible = true;
  private contactsNext?: Cursor | null;
  private readonly typists = new Map<string, Timeout>();
  get typing() {
    return this.typists.size > 0;
  }
  get typingNames() {
    const convo = this.data.convo;
    return [...this.typists.keys()]
      .map(id => convo?.members?.find(m => m.id === id)?.name ?? convo?.user.name ?? id)
      .join(', ');
  }
  textStore?: LichessStorage;
  replyTo?: Msg;
  editing?: Msg;
  draft = '';
  attachments?: AttachmentDraft;
  boards?: BoardDraft;
  private readonly boardDrafts = new Map<string, BoardDraft>();
  private readonly attachmentDrafts = new Map<string, AttachmentDraft>();
  private readonly evictedOutbox = new Map<string, Msg[]>();
  submissionError = '';
  error = false;
  readonly selected = new Map<string, Msg>();
  readonly conversations = new Map<string, Convo>();
  private generation = 0;
  private contactsChanging?: Set<string>;
  private readonly sending = new Set<string>();
  private readonly acknowledging = new Set<string>();
  readonly historyReads = new HistoryReads();
  readonly readVisibility = new ReadVisibility(() => this.setRead());
  failedOpen?: string;
  private readonly submittedDrafts = new Map<string, SubmittedDraft>();
  private readonly removedThreads = new Set<string>();
  private forwardKey?: string;
  private readonly forwardNonces = new Map<string, string>();

  constructor(
    public data: MsgData,
    readonly redraw: Redraw,
    readonly compact = false,
  ) {
    this.pane = data.convo ? 'convo' : 'side';
    this.contactsNext = data.contactsNext;
    this.connected = network.websocketHandler(this);
    if (data.convo) {
      this.conversations.set(data.convo.user.id, data.convo);
      this.onLoadConvo(data.convo);
    }
    void this.mailbox.loadCollection();
    setInterval(() => {
      if (this.global && this.roomVisible && this.pane === 'convo' && !document.hidden)
        void network.watchGlobal();
    }, 45000);
    window.addEventListener('focus', this.setRead);
    document.addEventListener('close', this.setRead, true);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.global && this.roomVisible && this.pane === 'convo')
        void this.openConvo(globalChatId, true);
      else this.setRead();
    });
  }

  get global() {
    return this.data.convo?.user.id === globalChatId;
  }

  private remember(convo: Convo) {
    this.conversations.delete(convo.user.id);
    this.conversations.set(convo.user.id, convo);
    this.trimCache(convo.user.id);
  }

  private trimCache(active: string | undefined) {
    let rows = 0,
      count = 0;
    for (const [id, cached] of [...this.conversations].reverse()) {
      if (id === active) continue;
      if (count < 20 && rows + cached.msgs.length <= 2000) {
        ++count;
        rows += cached.msgs.length;
        continue;
      }
      this.conversations.delete(id);
      const pending = cached.msgs.filter(m => m.pending);
      if (pending.length) this.evictedOutbox.set(id, pending);
      this.pageCursors.delete(id);
      if (!this.attachmentDrafts.get(id)?.active) this.attachmentDrafts.delete(id);
      if (!this.boardDrafts.get(id)?.active) this.boardDrafts.delete(id);
    }
  }

  openConvo = async (userId: string, refresh = false) => {
    if (this.compact && userId !== globalChatId) {
      location.assign(chatPath(userId));
      return;
    }
    if (refresh && this.data.convo?.user.id !== userId) return;
    this.failedOpen = undefined;
    if (!refresh) {
      scroller.followNewest();
      this.preview.reset();
      this.mailbox.openPanel();
      this.mailbox.selecting = false;
      this.mailbox.page = this.mailbox.page === 'archive' ? 'archive' : 'chats';
      if (this.mailbox.state(userId).unread) void this.mailbox.change(userId, 'unread', 'false');
      this.removedThreads.delete(userId);
      this.cancelCompose();
      this.selected.clear();
      this.data.convo = this.conversations.get(userId);
      this.pane = 'convo';
      this.loading = !this.data.convo;
      if (this.data.convo) this.onLoadConvo(this.data.convo);
    }
    const alreadyOpen = this.data.convo?.user.id === userId;
    const generation = ++this.generation;
    this.error = false;
    this.redraw();
    try {
      const { page, read } = await this.historyReads.run(userId, async read => ({
        page: await network.conversation(userId, undefined, this.compact),
        read,
      }));
      if (generation !== this.generation || read.cancelled || this.removedThreads.has(userId)) return;
      const { convo, names } = page;
      if (names) Object.assign(this.data.names, names);
      const old = this.conversations.get(userId);
      const newest = new Map(convo.msgs.map(m => [m.id, m]));
      const oldest = convo.msgs[convo.msgs.length - 1];
      for (const m of [...(old?.msgs ?? []), ...(this.evictedOutbox.get(userId) ?? [])]) {
        const beyondPage = convo.next && oldest && newestFirst(m, oldest) > 0;
        const snapshot = newest.get(m.id);
        if (snapshot ? m.revision > snapshot.revision : m.pending || beyondPage) newest.set(m.id, m);
      }
      convo.msgs = read.apply([...newest.values()], convo);
      this.evictedOutbox.delete(userId);
      const pins = new Map(convo.pinned.map(m => [m.id, m]));
      for (const [id, { msg }] of read.messages) {
        if (msg?.pinnedAt && !msg.deleted) pins.set(id, msg);
        else pins.delete(id);
      }
      convo.pinned = [...pins.values()].sort((a, b) => Number(b.pinnedAt) - Number(a.pinnedAt)).slice(0, 3);
      this.data.convo = convo;
      this.search.result = undefined;
      this.remember(convo);
      if (!this.compact)
        history.replaceState({ contact: userId }, '', chatPath(convo.user.group ? userId : convo.user.name));
      if (alreadyOpen) {
        if (!this.pageCursors.has(userId) || !convo.next) {
          this.pageCursors.delete(userId);
          this.canGetMoreSince = convo.next ?? undefined;
        }
        this.acknowledge(convo, false);
        requestAnimationFrame(this.setRead);
      } else this.onLoadConvo(convo);
    } catch {
      if (generation === this.generation) {
        this.error = true;
        this.failedOpen = userId;
      }
    } finally {
      if (generation === this.generation) {
        this.loading = false;
        this.redraw();
      }
    }
  };

  showSide = () => {
    ++this.generation;
    this.stopTyping();
    this.pane = 'side';
    if (this.failedOpen) this.error = false;
    this.failedOpen = undefined;
    this.loading = false;
    this.redraw();
  };

  getMore = async () => {
    const convo = this.data.convo,
      before = this.canGetMoreSince;
    if (!convo || !before || this.fetchingHistory.has(convo.user.id)) return;
    const user = convo.user.id;
    this.fetchingHistory.add(user);
    this.canGetMoreSince = undefined;
    try {
      await this.historyReads.run(user, async read => {
        const { convo: page } = await network.conversation(user, before);
        const current = this.data.convo;
        if (current?.user.id !== user || read.cancelled || this.removedThreads.has(user)) return;
        const rows = new Map(current.msgs.map(m => [m.id, m]));
        for (const m of read.apply(page.msgs))
          if ((rows.get(m.id)?.revision ?? -1) < m.revision) rows.set(m.id, m);
        current.msgs = [...rows.values()].sort(newestFirst);
        this.canGetMoreSince = page.next ?? undefined;
        this.pageCursors.set(user, this.canGetMoreSince);
        this.acknowledge(current, false);
      });
    } catch {
      if (this.data.convo?.user.id === user) {
        this.canGetMoreSince = before;
        this.error = true;
      }
    } finally {
      this.fetchingHistory.delete(user);
    }
    this.redraw();
  };

  revokeMedia(user: string): void {
    const self = user === this.data.me.id;
    const affected = (peer?: string) => self || user === peer;
    this.historyReads.revokeMedia(self ? undefined : user);
    for (const [peer, convo] of this.conversations)
      if (affected(peer)) {
        convo.msgs.forEach(redactMedia);
        convo.pinned.forEach(redactMedia);
      }
    for (const [peer, rows] of this.evictedOutbox) if (affected(peer)) rows.forEach(redactMedia);
    for (const contact of this.data.contacts) if (affected(contact.user.id)) redactMedia(contact.lastMsg);
    if (affected(this.data.convo?.user.id)) {
      this.preview.reset();
      this.mailbox.openPanel();
      this.selected.forEach(redactMedia);
      if (this.replyTo) redactMedia(this.replyTo);
      if (this.editing) {
        redactMedia(this.editing);
        this.attachments?.revoke();
      }
    }
    for (const [peer, draft] of this.attachmentDrafts)
      if (affected(peer)) {
        draft.revoke();
        this.attachmentDrafts.delete(peer);
      }
  }

  private onLoadConvo(convo: Convo) {
    let boards = this.boardDrafts.get(convo.user.id);
    if (!boards) {
      boards = new BoardDraft(this.redraw);
      this.boardDrafts.set(convo.user.id, boards);
    }
    this.boards = boards;
    let attachments = this.attachmentDrafts.get(convo.user.id);
    if (!attachments) {
      attachments = new AttachmentDraft(
        'msg',
        convo.user.id,
        [],
        editPhoto,
        glyphElement,
        type => void composeCard(this, type),
        boards.takeFile,
      );
      this.attachmentDrafts.set(convo.user.id, attachments);
    }
    this.attachments = attachments;
    this.submissionError = '';
    this.textStore = storage.make(`msg:area:${this.data.me.id}:${convo.user.id}`);
    this.draft = this.textStore.get() || '';
    this.boards.update(this.draft);
    this.preview.update(this.draft);
    this.canGetMoreSince = this.pageCursors.has(convo.user.id)
      ? this.pageCursors.get(convo.user.id)
      : (convo.next ?? undefined);
    for (const timeout of this.typists.values()) clearTimeout(timeout);
    this.typists.clear();
    this.acknowledge(convo, false);
    requestAnimationFrame(this.setRead);
  }

  updateDraft = (text: string) => {
    const submitted = this.data.convo && this.submittedDrafts.get(this.data.convo.user.id);
    if (!this.editing && submitted) submitted.changed = true;
    this.draft = text;
    if (!this.editing) this.boards?.update(text);
    this.preview.update(text);
    if (!this.editing) this.textStore?.set(text);
    if (text.trim()) this.sendTyping();
    else this.stopTyping();
    this.redraw();
  };

  compose = (msg: Msg, edit = false) => {
    this.preview.reset();
    if (this.editing) this.cancelCompose();
    if (edit && this.data.convo)
      this.attachments = new AttachmentDraft(
        'msg',
        this.data.convo.user.id,
        msg.attachments,
        editPhoto,
        glyphElement,
      );
    this.replyTo = edit ? undefined : msg;
    this.editing = edit ? msg : undefined;
    this.draft = edit ? msg.text : this.textStore?.get() || '';
    this.redraw();
    requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.msg-app textarea')?.focus());
  };

  cancelCompose = () => {
    if (this.editing && this.data.convo) {
      this.attachments?.abandon();
      this.attachments = this.attachmentDrafts.get(this.data.convo.user.id);
    }
    this.replyTo = this.editing = undefined;
    this.draft = this.textStore?.get() || '';
  };

  post = async (text: string): Promise<boolean> => {
    let convo = this.data.convo;
    const boardDraft = this.editing ? undefined : this.boards;
    if (
      !convo ||
      !convo.postable ||
      (!text.trim() && !this.attachments?.active && !boardDraft?.active) ||
      boardDraft?.ready === false ||
      this.attachments?.ready === false ||
      text.length > 8000 ||
      this.sending.has(convo.user.id)
    )
      return false;
    const draft = this.attachments;
    const activeBoards = () => boardDraft?.entries.filter(entry => entry.board) ?? [];
    const entries = activeBoards();
    const boards = entries.map(entry => entry.submission()!);
    const boardDraftKeys = entries.length ? entries.map(entry => entry.key) : undefined;
    const boardSubmission = boards.length ? boards : undefined;
    const preview = boardSubmission ? undefined : this.preview.forSend(text);
    if (preview?.file && draft) draft.stagePreview(preview.file);
    if (draft?.active) {
      const textStore = this.textStore;
      const reply = this.replyTo;
      const boardState = JSON.stringify(boards);
      this.sending.add(convo.user.id);
      let ready = false;
      try {
        ready = await draft.prepare();
      } finally {
        this.sending.delete(convo.user.id);
      }
      // A socket refresh can replace this conversation while its files are screened.
      // Queue against the latest snapshot only if the same composer is still open.
      const current = this.data.convo;
      const currentEntries = activeBoards();
      if (
        !ready ||
        !current?.postable ||
        current.user.id !== convo.user.id ||
        current.relations.in === false ||
        current.relations.out === false ||
        this.textStore !== textStore ||
        this.attachments !== draft ||
        text !== this.draft ||
        this.replyTo !== reply ||
        (boardDraft && !boardDraft.ready) ||
        currentEntries.some((entry, index) => entry !== entries[index]) ||
        boardState !== JSON.stringify(currentEntries.map(entry => entry.submission())) ||
        (preview && this.preview.value !== preview)
      )
        return false;
      convo = current;
    }
    if (this.editing) return this.act(this.editing, 'edit', text, draft);
    this.submissionError = '';
    const card = boardSubmission
      ? { boards: entries.map(entry => entry.snapshot()) }
      : preview && { preview: preview.meta };
    const earlier = convo.msgs.find(
      m =>
        m.pending === 'failed' &&
        m.text === text.trim() &&
        JSON.stringify(m.card ?? null) === JSON.stringify(card ?? null) &&
        JSON.stringify(m.boardSubmission) === JSON.stringify(boardSubmission) &&
        m.reply?.id === this.replyTo?.id &&
        (m.attachments ?? []).join(',') === (this.attachments?.ids ?? []).join(','),
    );
    if (earlier) {
      earlier.boardDraftKeys = boardDraftKeys;
      return this.sendPending(convo, earlier);
    }
    const nonce = window.crypto.randomUUID();
    const msg: Msg = {
      id: `${this.data.me.id}_${nonce}`,
      text: text.trim(),
      card,
      boardSubmission,
      boardDraftKeys,
      attachments: this.attachments?.ids,
      user: this.data.me.id,
      date: new Date(),
      revision: 0,
      history: [],
      reactions: [],
      nonce,
      pending: 'sending',
      reply: this.replyTo && {
        id: this.replyTo.id,
        user: this.replyTo.user,
        text: this.replyTo.text.slice(0, 1000),
      },
    };
    convo.msgs.unshift(msg);
    // Keep the editable draft until the server accepts this nonce.
    this.stopTyping();
    scroller.followNewest();
    this.redraw();
    return this.sendPending(convo, msg);
  };

  async sendCard(card: NonNullable<Msg['card']>, onQueued?: () => void): Promise<boolean> {
    const convo = this.data.convo;
    if (!convo?.postable || this.sending.has(convo.user.id)) return false;
    onQueued?.();
    const text = card.poll ? [card.poll.question, ...card.poll.options].join('\n') : '@' + card.contact;
    const failed = convo.msgs.find(
      m => m.pending === 'failed' && m.text === text && JSON.stringify(m.card) === JSON.stringify(card),
    );
    if (failed) return this.sendPending(convo, failed);
    const nonce = window.crypto.randomUUID();
    const msg: Msg = {
      id: this.data.me.id + '_' + nonce,
      nonce,
      text,
      card,
      user: this.data.me.id,
      date: new Date(),
      revision: 0,
      history: [],
      reactions: [],
      pending: 'sending',
    };
    convo.msgs.unshift(msg);
    return this.sendPending(convo, msg);
  }

  discardFailed(msg: Msg) {
    const convo = this.data.convo;
    if (!convo || msg.pending !== 'failed') return;
    convo.msgs = convo.msgs.filter(m => m !== msg);
    this.selected.delete(msg.id);
    this.redraw();
  }

  retry = (msg: Msg) => this.data.convo && this.sendPending(this.data.convo, msg);

  private async sendPending(convo: Convo, msg: Msg): Promise<boolean> {
    if (this.sending.has(convo.user.id)) return false;
    this.submissionError = '';
    msg.pending = 'sending';
    this.sending.add(convo.user.id);
    const submitted: SubmittedDraft = { id: msg.id, changed: false };
    this.submittedDrafts.set(convo.user.id, submitted);
    const textStore = storage.make(`msg:area:${this.data.me.id}:${convo.user.id}`);
    this.redraw();
    const media = this.historyReads.trackMedia(convo.user.id);
    try {
      const sent = await network
        .post(
          convo.user.id,
          msg.text,
          msg.nonce!,
          msg.reply?.id,
          undefined,
          undefined,
          msg.attachments,
          msg.card,
          msg.boardSubmission,
        )
        .catch(error => {
          if (submitted.confirmed) return submitted.confirmed;
          throw error;
        });
      if (media.revoked) redactMedia(sent);
      this.attachmentDrafts.get(convo.user.id)?.accepted(msg.attachments ?? []);
      const boards = this.boardDrafts.get(convo.user.id);
      // Retrying a failed bubble must not consume a new draft of the same game.
      if (boards && msg.boardDraftKeys)
        for (const [index, key] of msg.boardDraftKeys.entries()) {
          const entry = boards.entries.find(entry => entry.key === key);
          if (entry && JSON.stringify(entry.submission()) === JSON.stringify(msg.boardSubmission?.[index]))
            boards.remove(entry, false);
        }
      if (
        !msg.card?.contact &&
        !msg.card?.poll &&
        !submitted.changed &&
        (textStore.get() ?? '').trim() === msg.text
      ) {
        textStore.remove();
        if (this.data.convo?.user.id === convo.user.id && !this.editing && this.draft.trim() === msg.text) {
          this.preview.reset();
          this.draft = '';
        }
        if (this.data.convo?.user.id === convo.user.id && this.replyTo?.id === msg.reply?.id)
          this.replyTo = undefined;
      }
      this.receiveChange(convo.user.id, sent, 'new');
      return true;
    } catch (error) {
      if (this.data.convo?.user.id === convo.user.id)
        this.submissionError =
          error instanceof ValidationError && error.message === 'invalidBoard'
            ? i18n.inbox.invalidBoard
            : submissionError(error);
      if (msg.card?.poll) {
        msg.pending = 'failed';
        if (this.data.convo?.user.id === convo.user.id) this.submissionError = '';
      } else if (error instanceof ValidationError) {
        const cached = this.conversations.get(convo.user.id);
        if (cached) cached.msgs = cached.msgs.filter(m => m.id !== msg.id);
        const remaining = this.evictedOutbox.get(convo.user.id)?.filter(m => m.id !== msg.id);
        if (remaining?.length) this.evictedOutbox.set(convo.user.id, remaining);
        else this.evictedOutbox.delete(convo.user.id);
      } else msg.pending = 'failed';
      return false;
    } finally {
      this.historyReads.finishMedia(media);
      this.submittedDrafts.delete(convo.user.id);
      this.sending.delete(convo.user.id);
      this.redraw();
    }
  }

  receiveChange = (user: string, msg: Msg, kind: string) => {
    const submitted = this.submittedDrafts.get(user);
    if (submitted?.id === msg.id) submitted.confirmed = msg;
    const convo = this.conversations.get(user);
    const history = user === this.data.convo?.user.id ? this.mailbox.history : undefined;
    const outbox = this.evictedOutbox.get(user);
    if (outbox?.some(m => m.id === msg.id)) {
      const remaining = outbox.filter(m => m.id !== msg.id);
      if (remaining.length) this.evictedOutbox.set(user, remaining);
      else this.evictedOutbox.delete(user);
    }
    const old =
      convo?.msgs.find(m => m.id === msg.id) ??
      convo?.pinned.find(m => m.id === msg.id) ??
      history?.find(m => m.id === msg.id);
    if (old && old.revision > msg.revision) return;
    this.contactsChanging?.add(user);
    if (kind === 'new') this.removedThreads.delete(user);
    msg.deliveredAt ||= old?.deliveredAt;
    msg.readAt ||= old?.readAt;
    if (history)
      this.mailbox.history = history.flatMap(m =>
        m.id !== msg.id || m.revision > msg.revision ? [m] : this.mailbox.matches(msg) ? [msg] : [],
      );
    this.historyReads.changed(user, msg, kind === 'new');
    if (user === this.data.convo?.user.id && this.selected.has(msg.id)) this.selected.set(msg.id, msg);
    if (convo) {
      const index = convo.msgs.findIndex(m => m.id === msg.id);
      if (index >= 0) convo.msgs[index] = msg;
      else if (kind === 'new') {
        convo.msgs.push(msg);
        convo.msgs.sort(newestFirst);
        if (this.compact && convo.msgs.length > this.msgsPerPage) convo.msgs.length = this.msgsPerPage;
        if (user !== this.data.convo?.user.id) this.trimCache(this.data.convo?.user.id);
      }
      convo.pinned = convo.pinned.filter(m => m.id !== msg.id);
      if (msg.pinnedAt && !msg.deleted) convo.pinned.unshift(msg);
      convo.pinned.sort((a, b) => b.pinnedAt!.getTime() - a.pinnedAt!.getTime());
      convo.pinned = convo.pinned.slice(0, 3);
      this.acknowledge(convo, false);
    }
    const contact = this.data.contacts.find(c => c.user.id === user);
    if (contact && ((kind === 'new' && msg.date >= contact.lastMsg.date) || contact.lastMsg.id === msg.id)) {
      contact.lastMsg = {
        ...msg,
        read: !!msg.readAt || !!msg.deleted || (contact.lastMsg.id === msg.id && contact.lastMsg.read),
      };
      if (kind === 'new') this.data.contacts = [contact, ...this.data.contacts.filter(c => c !== contact)];
    } else if (!this.compact && !contact && kind === 'new') void this.refreshContacts();
    if (user === this.data.convo?.user.id) {
      this.receiveTyping(user, true, msg.user);
      requestAnimationFrame(this.setRead);
    }
    this.redraw();
  };

  receiveReceipt = (event: { user: string; receipts: Receipt[] }) => {
    this.contactsChanging?.add(event.user);
    const convo = this.conversations.get(event.user);
    const receipts = new Map(event.receipts.map(r => [r.id, r]));
    this.historyReads.received(event.user, event.receipts);
    const history = event.user === this.data.convo?.user.id ? this.mailbox.history : undefined;
    for (const msg of [...(convo?.msgs ?? []), ...(convo?.pinned ?? []), ...(history ?? [])]) {
      const receipt = receipts.get(msg.id);
      if (!receipt) continue;
      applyReceipt(msg, receipt);
    }
    const contact = this.data.contacts.find(c => c.user.id === event.user);
    const lastId =
      contact?.lastMsg.id ||
      convo?.msgs.find(
        m => m.user === contact?.lastMsg.user && Number(m.date) === Number(contact?.lastMsg.date),
      )?.id;
    const lastReceipt = lastId ? receipts.get(lastId) : undefined;
    if (contact && lastReceipt?.deliveredAt) contact.lastMsg.deliveredAt = new Date(lastReceipt.deliveredAt);
    if (contact && lastReceipt?.readAt) {
      contact.lastMsg.readAt = new Date(lastReceipt.readAt);
      contact.lastMsg.read = true;
    }
    this.redraw();
  };

  removeMessage = (user: string, id: string) => {
    if (user === this.data.convo?.user.id)
      this.mailbox.history = this.mailbox.history?.filter(m => m.id !== id);
    this.contactsChanging?.add(user);
    this.historyReads.removed(user, id);
    const convo = this.conversations.get(user);
    if (convo) {
      convo.msgs = convo.msgs.filter(m => m.id !== id);
      convo.pinned = convo.pinned.filter(m => m.id !== id);
    }
    this.selected.delete(id);
    void this.refreshContacts();
    this.redraw();
  };

  act = async (msg: Msg, action: string, value = '', edit?: AttachmentDraft): Promise<boolean> => {
    const user = this.data.convo?.user.id;
    if (!user) return false;
    const media = this.historyReads.trackMedia(user);
    const attachments = edit?.ids;
    if (edit) this.sending.add(user);
    this.error = false;
    try {
      this.submissionError = '';
      const updated = await network.messageAction(user, msg, action, value, attachments);
      if (media.revoked) redactMedia(updated);
      if (edit && this.data.convo?.user.id === user && this.editing?.id === msg.id) {
        // The current editor started from the submitted files or, if reopened,
        // from the previous published revision. Preserve changes since that point.
        if (updated.revision > this.editing.revision) {
          const previous = this.attachments === edit ? attachments : this.editing.attachments;
          this.editing = updated;
          this.attachments?.rebaseRetained(previous ?? [], updated.attachments ?? []);
        }
        if (
          this.attachments === edit &&
          this.draft === value &&
          edit.ready &&
          edit.items.length === attachments?.length &&
          edit.items.every((item, i) => item.id === attachments[i])
        ) {
          this.cancelCompose();
        }
      }
      if (action === 'deleteMe' || action === 'remove') this.removeMessage(user, msg.id);
      else this.receiveChange(user, updated, 'update');
      return true;
    } catch (error) {
      if (this.data.convo?.user.id !== user || (edit && edit !== this.attachments)) return false;
      this.submissionError = submissionError(error);
      this.error = true;
      this.redraw();
      return false;
    } finally {
      this.historyReads.finishMedia(media);
      if (edit) this.sending.delete(user);
    }
  };

  forward = async (messages: Msg[], dest: string): Promise<boolean> => {
    const user = this.data.convo?.user.id;
    if (!user) return false;
    const key = `${user}:${dest}:${messages.map(m => m.id).join(',')}`;
    if (this.forwardKey !== key) {
      this.forwardNonces.clear();
      this.forwardKey = key;
    }
    try {
      for (const msg of messages) {
        const nonce = this.forwardNonces.get(msg.id) ?? window.crypto.randomUUID();
        this.forwardNonces.set(msg.id, nonce);
        await network.post(dest, '', nonce, undefined, msg.id, user);
      }
      this.forwardKey = undefined;
      this.forwardNonces.clear();
      this.selected.clear();
      await this.openConvo(dest);
      return true;
    } catch {
      this.error = true;
      this.redraw();
      return false;
    }
  };

  toggleSelect = (msg: Msg) => {
    if (this.selected.has(msg.id)) this.selected.delete(msg.id);
    else this.selected.set(msg.id, msg);
    this.redraw();
  };

  private acknowledge(convo: Convo, read: boolean, candidates: Msg[] = convo.msgs) {
    if (convo.user.id === globalChatId && !read) return;
    const msgs = candidates.filter(
      m => m.user !== this.data.me.id && !m.deleted && !m.pending && !(read ? m.readAt : m.deliveredAt),
    );
    for (let offset = 0; offset < msgs.length; offset += 100) {
      const batch = msgs.slice(offset, offset + 100),
        key = `${read}:${batch.map(m => m.id).join(',')}`;
      if (this.acknowledging.has(key)) continue;
      this.acknowledging.add(key);
      void network
        .acknowledge(
          convo.user.id,
          batch.map(m => m.id),
          read,
        )
        .then(data => {
          this.receiveReceipt({ user: convo.user.id, receipts: data.receipts });
        })
        .catch(() => {})
        .finally(() => this.acknowledging.delete(key));
    }
  }

  setRead = () => {
    const convo = this.data.convo;
    if (
      !convo ||
      this.pane !== 'convo' ||
      !document.hasFocus() ||
      document.hidden ||
      document.querySelector('dialog[open]')
    )
      return;
    this.acknowledge(convo, true, this.readVisibility.messages());
  };

  searchInput = async (q: string) => {
    this.search = { input: q };
    if (q.length < 2) {
      this.search.result = undefined;
      this.redraw();
      return;
    }
    try {
      await new Promise(resolve => setTimeout(resolve, 160));
      if (this.search.input !== q) return;
      const result = await network.search(q);
      if (this.search.input === q) this.search.result = result;
    } catch {
      this.error = true;
    }
    this.redraw();
  };

  refreshContacts = async () => {
    if (this.compact) return;
    const changed = (this.contactsChanging = new Set<string>());
    const organizationVersion = this.mailbox.version;
    try {
      const data = await network.loadContacts();
      if (changed === this.contactsChanging) {
        const current = new Map(this.data.contacts.map(c => [c.user.id, c]));
        const fresh = data.contacts
          .filter(c => !this.removedThreads.has(c.user.id))
          .map(c => (changed.has(c.user.id) ? (current.get(c.user.id) ?? c) : c));
        const seen = new Set(fresh.map(c => c.user.id));
        const boundary = data.contactsNext?.before;
        const retained = this.data.contacts.filter(
          c =>
            !seen.has(c.user.id) &&
            !this.removedThreads.has(c.user.id) &&
            (changed.has(c.user.id) || (boundary !== undefined && c.lastMsg.date.getTime() <= boundary)),
        );
        this.data.contacts = [...fresh, ...retained];
        if (boundary === undefined || !retained.some(c => c.lastMsg.date.getTime() <= boundary))
          this.contactsNext = data.contactsNext;
        if (organizationVersion === this.mailbox.version && data.organization)
          this.mailbox.setOrganization(data.organization);
        void this.mailbox.loadCollection(false, true);
      }
      this.redraw();
    } catch {
      /* The next reconnect retries this read. */
    } finally {
      if (changed === this.contactsChanging) this.contactsChanging = undefined;
    }
  };

  loadMoreContacts = async () => {
    const cursor = this.contactsNext;
    if (this.loadingContacts || !cursor) return;
    this.loadingContacts = true;
    try {
      const more = await network.loadMoreContacts(cursor);
      if (cursor !== this.contactsNext) return;
      this.contactsNext = more.next;
      const ids = new Set(this.data.contacts.map(c => c.user.id));
      this.data.contacts.push(
        ...more.contacts.filter(c => !ids.has(c.user.id) && !this.removedThreads.has(c.user.id)),
      );
    } catch {
      this.error = true;
    } finally {
      this.loadingContacts = false;
      this.redraw();
    }
  };

  delete = async () => {
    const user = this.data.convo?.user.id;
    if (!user) return;
    try {
      await network.del(user);
      this.removeThread(user);
    } catch {
      this.error = true;
      this.redraw();
    }
  };

  block = () => this.relation(true);
  removeThread = (user: string) => {
    this.historyReads.invalidate(user);
    this.mailbox.removeContact(user);
    this.contactsChanging?.add(user);
    this.removedThreads.add(user);
    this.conversations.delete(user);
    this.evictedOutbox.delete(user);
    this.pageCursors.delete(user);
    this.attachmentDrafts.get(user)?.abandon();
    this.attachmentDrafts.delete(user);
    this.boardDrafts.get(user)?.clear();
    this.boardDrafts.delete(user);
    storage.make(`msg:area:${this.data.me.id}:${user}`).remove();
    this.data.contacts = this.data.contacts.filter(c => c.user.id !== user);
    if (this.data.convo?.user.id === user) {
      this.data.convo = undefined;
      this.selected.clear();
      this.cancelCompose();
      this.showSide();
      history.replaceState({}, '', '/inbox');
    }
    this.redraw();
  };
  unblock = () => this.relation(false);
  private async relation(block: boolean) {
    const user = this.data.convo?.user.id;
    if (!user) return;
    try {
      await (block ? network.block(user) : network.unblock(user));
      await this.openConvo(user);
    } catch {
      this.error = true;
      this.redraw();
    }
  }
  changeBlockBy = (user: string) => {
    if (user === this.data.convo?.user.id) void this.openConvo(user, true);
  };

  sendTyping = throttle(3000, () => {
    const user = this.data.convo?.user.id;
    if (user && this.draft.trim()) void network.typing(user).catch(() => {});
  });
  stopTyping = () => {
    const user = this.data.convo?.user.id;
    if (user) void network.typing(user, false).catch(() => {});
  };
  receiveTyping = (user: string, cancel = false, sender = user) => {
    if (user !== this.data.convo?.user.id) return;
    clearTimeout(this.typists.get(sender));
    this.typists.delete(sender);
    if (!cancel)
      this.typists.set(
        sender,
        setTimeout(() => {
          this.typists.delete(sender);
          this.redraw();
        }, 5000),
      );
    this.redraw();
  };
  onReconnect = () => {
    if (this.data.convo) void this.openConvo(this.data.convo.user.id, true);
    void this.refreshContacts();
  };
}
