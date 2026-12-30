import { positionText } from 'lib/nvui/board';
import { hl, onInsert, type VNode } from 'lib/view';

import type PuzzleCtrl from '../ctrl';

export default function blindMove(ctrl: PuzzleCtrl): VNode {
  const setup = ctrl.boardSetup();
  const ready = setup.canMove && setup.legalMoves.length > 0 && !ctrl.resolvingNotation;
  return hl(
    'form.puzzle__move',
    {
      key: ctrl.data.puzzle.id,
      hook: onInsert<HTMLFormElement>(form => {
        const input = form.elements.namedItem('move') as HTMLInputElement;
        form.addEventListener('submit', event => {
          event.preventDefault();
          if (input.readOnly || !input.value.trim()) return;
          const notation = input.value.trim();
          input.value = '';
          input.focus();
          void ctrl.submitNotation(notation);
        });
      }),
    },
    [
      hl('label', { attrs: { for: 'puzzle-move' } }, i18n.nvui.accessibleMoveInput),
      hl('div', [
        hl('input#puzzle-move', {
          attrs: {
            type: 'text',
            name: 'move',
            readonly: !ready,
            maxlength: 32,
            autocomplete: 'off',
            autocapitalize: 'off',
            spellcheck: 'false',
            'aria-describedby': 'puzzle-position',
          },
        }),
        hl('button.button', { attrs: { type: 'submit', disabled: !ready } }, i18n.nvui.accessiblePlayMove),
      ]),
      hl('span', { attrs: { role: 'alert' } }, ctrl.notationError ?? ''),
      hl('span#puzzle-position', { attrs: { hidden: true } }, positionText(setup.position)),
    ],
  );
}
