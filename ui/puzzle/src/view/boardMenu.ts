import { h } from 'snabbdom';

import { toggle } from 'lib';
import { licon } from 'lib/licon';
import { renderNodesTxt } from 'lib/tree/notation';
import { boardMenu as menuDropdown, hl } from 'lib/view';
import { cmnToggleWrapProp } from 'lib/view/cmn-toggle';

import type PuzzleCtrl from '../ctrl';

export default function (ctrl: PuzzleCtrl) {
  return menuDropdown(ctrl.redraw, ctrl.menu, menu => [
    h('section', [
      menu.flip(i18n.site.flipBoard, ctrl.flipped(), () => {
        ctrl.flip();
        ctrl.menu.toggle();
      }),
    ]),
    h('section', [
      menu.zenMode(true),
      menu.blindfold(
        toggle(ctrl.blindfold(), v => ctrl.blindfold(v)),
        true,
      ),
      cmnToggleWrapProp({
        id: 'puzzle-move-annotations',
        name: i18n.site.moveAnnotations,
        prop: ctrl.moveAnnotations,
        redraw: ctrl.redraw,
      }),
    ]),
    studyButton(ctrl),
    h('section.board-menu__links', [
      h(
        'a.text',
        { attrs: { target: '_blank', href: '/account/preferences/display', 'data-icon': licon.Gear } },
        i18n.preferences.display,
      ),
    ]),
  ]);
}

const hiddenInput = (name: string, value: string) => h('input', { attrs: { type: 'hidden', name, value } });

function renderPgnInput(ctrl: PuzzleCtrl): string {
  const puzURL = `${location.origin}/training/${ctrl.data.puzzle.id}`;
  const tags = [
    ['Site', puzURL],
    ['FEN', ctrl.initialNode.fen],
  ]
    .map(([k, v]) => `[${k} "${v}"]\n`)
    .join('');
  const linkPreamble = ` {${puzURL}} `;
  return tags + linkPreamble + renderNodesTxt(ctrl.initialNode, true);
}

function studyButton(ctrl: PuzzleCtrl) {
  if (ctrl.mode === 'play') return undefined;
  return h(
    'section.board-menu__study',
    hl('form', { attrs: { action: '/study/as', method: 'post', target: '_blank' } }, [
      hiddenInput('pgn', renderPgnInput(ctrl)),
      hiddenInput('fen', ctrl.initialNode.fen),
      hiddenInput('orientation', ctrl.pov),
      hiddenInput('mode', 'gamebook'),
      hl(
        'button.button.text',
        { attrs: { type: 'submit', 'data-icon': licon.StudyBoard } },
        i18n.site.toStudy,
      ),
    ]),
  );
}
