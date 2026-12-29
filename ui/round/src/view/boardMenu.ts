import { toggle, type Toggle } from 'lib';
import { displayColumns, isTouchDevice } from 'lib/device';
import { storage } from 'lib/storage';
import {
  hl,
  type LooseVNode,
  type LooseVNodes,
  type BoardMenu,
  boardMenu as menuDropdown,
  boolPrefXhrToggle,
} from 'lib/view';
import { bookmarkStar } from 'lib/view/bookmark';
import { cmnToggleWrap } from 'lib/view/cmn-toggle';

import type RoundController from '../ctrl';

export default function (ctrl: RoundController): LooseVNode {
  return roomBoardMenu(ctrl.redraw, ctrl.menu, ctrl.flip, ctrl.flipNow, menu => {
    const d = ctrl.data,
      spectator = d.player.spectator,
      portraitMobile = displayColumns() === 1 && isTouchDevice(),
      swapClockStorage = storage.boolean('swapClock');
    return [
      document.body.dataset.user &&
        !d.local && [
          bookmarkStar(
            { kind: 'game', ref: d.game.id },
            i18n.site.bookmarkThisGame,
            i18n.site.bookmarkThisGame,
          ),
          !document.body.classList.contains('kid') &&
            !ctrl.analysisActive &&
            bookmarkStar(
              {
                kind: 'position',
                source: 'game',
                ref: d.game.id,
                variant: d.game.variant.key,
                fen: ctrl.stepAt(ctrl.ply).fen,
                ply: ctrl.ply,
              },
              i18n.site.bookmarkPosition,
              i18n.site.bookmarkPosition,
            ),
        ],
      menu.blindfold(
        toggle(ctrl.blindfold(), v => ctrl.blindfold(v)),
        !spectator,
      ),
      'vibrate' in navigator &&
        cmnToggleWrap({
          id: 'haptics',
          name: i18n.site.roundVibrationFeedback,
          checked: ctrl.vibration(),
          change: v => ctrl.vibration(v),
          redraw: ctrl.redraw,
        }),
      portraitMobile &&
        cmnToggleWrap({
          id: 'swapClock',
          name: i18n.site.roundClockOnLeft,
          checked: swapClockStorage.get(),
          change: v => swapClockStorage.set(v),
          redraw: ctrl.redraw,
        }),

      menu.voiceInput(boolPrefXhrToggle('voice', !!ctrl.voiceMove), !spectator),
      !portraitMobile &&
        menu.keyboardInput(boolPrefXhrToggle('keyboardMove', !!ctrl.keyboardMove), !spectator),
      !spectator && (d.pref.submitMove || ctrl.voiceMove)
        ? menu.confirmMove(ctrl.confirmMoveToggle)
        : undefined,
    ];
  });
}

/** Common room settings; variant adapters supply only supported input controls. */
export function roomBoardMenu(
  redraw: Redraw,
  opened: Toggle,
  flipped: boolean,
  flip: () => void,
  controls: (menu: BoardMenu) => LooseVNodes = () => [],
): LooseVNode {
  return menuDropdown(redraw, opened, menu => [
    hl('section', [
      menu.flip(i18n.site.flipBoard, flipped, () => {
        flip();
        opened(false);
      }),
    ]),
    hl('section', [menu.zenMode(true), controls(menu)]),
    hl('section.board-menu__links', [
      hl(
        'a',
        { attrs: { target: '_blank', href: '/account/preferences/display' } },
        i18n.preferences.display,
      ),
      hl(
        'a',
        { attrs: { target: '_blank', href: '/account/preferences/game-behavior' } },
        i18n.preferences.gameBehavior,
      ),
    ]),
  ]);
}
