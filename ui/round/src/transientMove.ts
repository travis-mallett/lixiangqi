import { wsCancelPendingMove } from 'lib/socket';

import type { RoundSocket } from './socket';

// A gateway acknowledgement precedes the authoritative round move. Reconcile if that event is missed.
export default class TransientMove {
  constructor(readonly socket: RoundSocket) {}

  current: number | undefined = undefined;

  private readonly beforeUnload = (event: BeforeUnloadEvent): void => {
    event.preventDefault();
    event.returnValue = true;
  };

  protectNavigation = (pending: boolean): void => {
    site.unload.protectMove(pending ? this.socket.recover : undefined);
    if (pending) window.addEventListener('beforeunload', this.beforeUnload);
    else window.removeEventListener('beforeunload', this.beforeUnload);
  };

  register = (): void => {
    clearTimeout(this.current);
    this.protectNavigation(true);
    this.current = setTimeout(this.expire, 10000);
  };

  clear = (): void => {
    wsCancelPendingMove();
    clearTimeout(this.current);
    this.current = undefined;
    this.protectNavigation(false);
  };

  expire = (): void => {
    this.socket.reload();
  };
}
