import type { Convo, Msg, Receipt } from './interfaces';

export function newestFirst(a: Msg, b: Msg) {
  return Number(b.date) - Number(a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

export function redactMedia(msg: Msg) {
  msg.attachments = [];
  delete msg.attachmentLayout;
}

type MediaRequest = { chat: string; revoked: boolean };

// Each overlapping snapshot keeps its own intervening events until it has been merged.
export class HistoryRead {
  cancelled = false;
  readonly messages = new Map<string, { msg?: Msg; arrived?: boolean }>();
  readonly receipts = new Map<string, Receipt>();

  constructor(readonly media: MediaRequest) {}

  apply(rows: Msg[], latestPage?: Convo): Msg[] {
    if (this.cancelled) return [];
    // Redact just the stale response. Live events and local drafts may be newer.
    if (this.media.revoked) {
      (latestPage?.msgs ?? rows).forEach(redactMedia);
      latestPage?.pinned.forEach(redactMedia);
    }
    const result = new Map(rows.map(row => [row.id, row]));
    for (const [id, { msg, arrived }] of this.messages) {
      const row = result.get(id);
      if (!msg) result.delete(id);
      else if ((row && msg.revision >= row.revision) || (!row && arrived && latestPage)) result.set(id, msg);
    }
    for (const [id, receipt] of this.receipts) {
      const row = result.get(id);
      if (row) applyReceipt(row, receipt);
    }
    return [...result.values()].sort(newestFirst);
  }
}

export function applyReceipt(msg: Msg, receipt: Receipt) {
  if (receipt.deliveredAt) msg.deliveredAt = new Date(receipt.deliveredAt);
  if (receipt.readAt) msg.readAt = new Date(receipt.readAt);
}

export class HistoryReads {
  private readonly pending = new Map<string, Set<HistoryRead>>();

  // Only requests already in flight at revocation can replay the old access.
  private readonly mediaRequests = new Set<MediaRequest>();

  trackMedia(chat: string): MediaRequest {
    const request = { chat, revoked: false };
    this.mediaRequests.add(request);
    return request;
  }

  finishMedia(request: MediaRequest) {
    this.mediaRequests.delete(request);
  }

  revokeMedia(chat?: string) {
    for (const [peer, reads] of this.pending)
      if (chat === undefined || peer === chat)
        for (const read of reads) for (const { msg } of read.messages.values()) if (msg) redactMedia(msg);
    for (const request of this.mediaRequests)
      if (chat === undefined || request.chat === chat) request.revoked = true;
  }

  invalidate(chat: string) {
    for (const read of this.pending.get(chat) ?? []) read.cancelled = true;
    this.pending.delete(chat);
  }

  async run<T>(chat: string, load: (read: HistoryRead) => Promise<T>): Promise<T> {
    const reads = this.pending.get(chat) ?? new Set();
    this.pending.set(chat, reads);
    const read = new HistoryRead(this.trackMedia(chat));
    reads.add(read);
    try {
      return await load(read);
    } finally {
      this.finishMedia(read.media);
      reads.delete(read);
      if (!reads.size && this.pending.get(chat) === reads) this.pending.delete(chat);
    }
  }

  changed(chat: string, msg: Msg, arrived: boolean) {
    for (const read of this.pending.get(chat) ?? []) {
      const existing = read.messages.get(msg.id);
      if (existing && (!existing.msg || existing.msg.revision > msg.revision)) continue;
      read.messages.set(msg.id, { msg, arrived: arrived || existing?.arrived });
    }
  }

  removed(chat: string, id: string) {
    for (const read of this.pending.get(chat) ?? []) read.messages.set(id, {});
  }

  received(chat: string, receipts: Receipt[]) {
    for (const read of this.pending.get(chat) ?? [])
      for (const receipt of receipts) {
        const old = read.receipts.get(receipt.id);
        read.receipts.set(receipt.id, {
          ...receipt,
          deliveredAt: receipt.deliveredAt ?? old?.deliveredAt,
          readAt: receipt.readAt ?? old?.readAt,
        });
      }
  }
}
