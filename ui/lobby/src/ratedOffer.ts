import type { Pool } from './interfaces';

interface Offer {
  pool: Pool;
  requestId: string;
  hookId?: string;
}

/** An offer belongs to this page visit. Its request identity also cancels a late HTTP response. */
export default class RatedOffer {
  current?: Offer;

  constructor(
    private readonly create: (pool: Pool, requestId: string) => Promise<{ hook: { id: string } }>,
    private readonly remove: (requestId: string) => void,
    private readonly changed: () => void,
    private readonly failed: () => void,
  ) {}

  async toggle(pool: Pool) {
    if (this.current?.pool.id === pool.id) return this.cancel();
    if (this.current) return;
    const offer = { pool, requestId: globalThis.crypto.randomUUID() } as Offer;
    this.current = offer;
    this.changed();
    try {
      const result = await this.create(pool, offer.requestId);
      if (this.current === offer) offer.hookId = result.hook.id;
    } catch {
      if (this.current === offer) {
        this.cancel();
        this.failed();
      }
    }
  }

  removed(id: string) {
    if (this.current?.hookId === id) {
      this.current = undefined;
      this.changed();
    }
  }

  cancel() {
    const offer = this.current;
    if (!offer) return;
    this.current = undefined;
    this.remove(offer.requestId);
    this.changed();
  }
}
