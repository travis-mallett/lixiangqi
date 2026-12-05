import type { Msg, Receipt } from './interfaces';

export function newestFirst(a: Msg, b: Msg) {
  return Number(b.date) - Number(a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}

// Each overlapping snapshot keeps its own intervening events until it has been merged.
export class HistoryRead {
  cancelled = false;
  readonly messages = new Map<string, { msg?: Msg; arrived?: boolean }>();
  readonly receipts = new Map<string, Receipt>();

  apply(rows: Msg[], includeArrivals = false): Msg[] {
    if (this.cancelled) return [];
    const result = new Map(rows.map(row => [row.id, row]));
    for (const [id, { msg, arrived }] of this.messages) {
      const row = result.get(id);
      if (!msg) result.delete(id);
      else if ((row && msg.revision >= row.revision) || (!row && arrived && includeArrivals))
        result.set(id, msg);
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

  invalidate(chat: string) {
    for (const read of this.pending.get(chat) ?? []) read.cancelled = true;
    this.pending.delete(chat);
  }

  async run<T>(chat: string, load: (read: HistoryRead) => Promise<T>): Promise<T> {
    const reads = this.pending.get(chat) ?? new Set();
    this.pending.set(chat, reads);
    const read = new HistoryRead();
    reads.add(read);
    try {
      return await load(read);
    } finally {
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
