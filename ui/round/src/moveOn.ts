import { isSwitchable, isPlayerTurn } from 'lib/game';
import { storage } from 'lib/storage';

import type RoundController from './ctrl';
import { whatsNext } from './xhr';

export default class MoveOn {
  private readonly storage = storage.boolean(this.key);
  private pending?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly ctrl: RoundController,
    private readonly key: string,
  ) {}

  toggle = (): void => {
    this.storage.toggle();
    this.next(true);
  };

  get: () => boolean = this.storage.get;

  private readonly redirect = (href: string) => {
    this.ctrl.setRedirecting();
    window.location.href = href;
  };

  private canSwitch(): boolean {
    const d = this.ctrl.data;
    return !d.player.spectator && isSwitchable(d) && !isPlayerTurn(d) && this.get();
  }

  next = (force?: boolean): void => {
    clearTimeout(this.pending);
    this.pending = undefined;
    if (!this.canSwitch()) return;
    const d = this.ctrl.data;
    if (force) this.redirect('/round-next/' + d.game.id);
    else if (d.simul) {
      if (d.simul.hostId === this.ctrl.opts.userId && d.simul.nbPlaying > 1)
        this.redirect('/round-next/' + d.game.id);
    } else {
      // Let the move and any game-ending effects finish before leaving the board.
      const timer = setTimeout(async () => {
        if (!this.canSwitch()) return;
        const { next } = await whatsNext(this.ctrl);
        if (next && this.pending === timer && this.canSwitch()) this.redirect('/' + next);
      }, 2000);
      this.pending = timer;
    }
  };
}
