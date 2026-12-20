import { licon } from 'lib/licon';
import { hl, icon, type MaybeVNode } from 'lib/view';

import type PuzzleCtrl from '../ctrl';

export function allowance(ctrl: PuzzleCtrl): MaybeVNode {
  const move = ctrl.panelMove;
  if (!move?.allowance) return;
  const { left, total } = move.allowance;
  const won = ctrl.lastFeedback === 'win';
  // Long solutions can have dozens of turns. Keep the number exact and the track legible.
  const segments = total <= 12 ? total : 1;
  return hl(
    'div.puzzle__allowance',
    {
      class: {
        low: !won && left <= total / 2,
        last: !won && left <= 1,
        charged: move.glyph !== 'evaluating' && !ctrl.node.children.length,
      },
      attrs: { style: `--left:${left / total};--previous:${(left + 1) / total};--segments:${segments}` },
    },
    [
      hl(
        'div.count',
        { attrs: { role: 'status' } },
        won && !left ? i18n.puzzle.onLastMove : i18n.puzzle.movesLeft.asArray(left, hl('strong', left)),
      ),
      hl('div.energy', { key: left, attrs: { 'aria-hidden': 'true' } }, [
        hl('span.life', [icon(licon.Heart)()]),
        hl('div.track', [hl('span.spent'), hl('span.remaining')]),
      ]),
    ],
  );
}
