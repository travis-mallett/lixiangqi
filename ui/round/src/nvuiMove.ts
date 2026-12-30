import { coordinateMove } from '@lixiangqi/board';

import type { Notify } from 'lib/nvui/notify';

import { premovesEnabled } from './board';
import type RoundController from './ctrl';
import type { NvuiPlugin, SocketMove } from './interfaces';

/** A premove is valid only for the opponent's next move from the position in which it was entered. */
export function accessibleMoves(
  ctrl: RoundController,
  notify: Pick<Notify, 'text' | 'set'>,
): Omit<NvuiPlugin, 'render'> {
  let queued: SocketMove | undefined;
  let announcement: string;

  function announce(text: string) {
    notify.set(text);
    announcement = notify.text;
  }
  const invalid = (move: string) => announce(`${i18n.nvui.invalidMove}: ${move || i18n.site.none}`);
  function play(move: string, premove: boolean) {
    const [from, to] = coordinateMove(move);
    if (!ctrl.board.allowsMove(from, to)) return invalid(move);
    const sent = ctrl.actualSendMove({ u: move, revision: ctrl.data.moveRevision }, { premove });
    if (sent && notify.text === announcement) notify.set('');
  }

  function cancelPremove() {
    if (!queued) return;
    queued = undefined;
    if (notify.text === announcement) announce(i18n.nvui.premoveCancelled);
  }

  return {
    cancelPremove,
    submitMove(input) {
      const move = input.trim().toLowerCase();
      if (!move && queued) return cancelPremove();
      // Submitting a replacement withdraws the prior instruction, even on a typo.
      queued = undefined;
      if (!/^([a-i](?:10|[1-9])){2}$/.test(move)) return invalid(move);
      const { data } = ctrl;
      if (data.player.color !== data.game.player) {
        if (!premovesEnabled(data) || ctrl.replaying()) return invalid(move);
        queued = { u: move, revision: data.moveRevision };
        announce(i18n.nvui.premoveRecorded(move));
      } else play(move, false);
    },
    playPremove(previousRevision) {
      if (!queued) return;
      if (queued.revision !== previousRevision || !premovesEnabled(ctrl.data)) return cancelPremove();
      const { u } = queued;
      queued = undefined;
      if (notify.text === announcement) notify.set('');
      play(u, true);
    },
  };
}
