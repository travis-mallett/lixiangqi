import type { VNode } from 'snabbdom';

import { banqiSeatLabel } from 'lib/game/view/banqiRail';
import { type XiangqiSide as Color, xiangqiSides as COLORS } from 'lib/game/xiangqi';
import { intersection } from 'lib/tree/path';
import type { TreePath } from 'lib/tree/types';
import { hl } from 'lib/view';
import { userTitle } from 'lib/view/userLink';

import type AnalyseCtrl from '../ctrl';
import type { Player } from '../interfaces';
import renderClocks from '../view/clocks';
import { renderMaterialDiffs } from '../view/materialDiffs';

function selectGameClockPath(ctrl: AnalyseCtrl): TreePath {
  if (ctrl.ongoing) {
    const last = ctrl.mainline[ctrl.mainline.length - 1];
    return last ? last.path : ctrl.path;
  }
  return ctrl.node.clock ? ctrl.path : ctrl.gamePath ? intersection(ctrl.path, ctrl.gamePath) : ctrl.path;
}

function resultTag(result: string): string {
  switch (result) {
    case '1':
      return 'good';
    case '0':
      return 'bad';
    default:
      return 'draw';
  }
}

function gameSideResult(ctrl: AnalyseCtrl, color: Color): string | undefined {
  if (ctrl.data.game.status.id < 30) return undefined;
  const winner = ctrl.data.game.winner;
  if (!winner) return '½';
  return winner === color ? '1' : '0';
}

function playerForColor(ctrl: AnalyseCtrl, color: Color): Player {
  return ctrl.data.player.color === color ? ctrl.data.player : ctrl.data.opponent;
}

function renderRecordedPlayerBar(
  ctrl: AnalyseCtrl,
  color: Color,
  clocks: [VNode, VNode] | undefined,
  materialDiffs: [VNode, VNode],
): VNode {
  const top = ctrl.bottomColor() !== color;
  const player = playerForColor(ctrl, color);
  const metadata = ctrl.tree.root.metadata;
  const fallbackName =
    metadata?.[color === 'red' ? 'Red' : 'Black'] ??
    metadata?.[color === 'red' ? 'red' : 'black'] ??
    (ctrl.variantKey === 'banqi' ? banqiSeatLabel(ctrl.node.fen, color) : undefined);

  const user = player.user;
  const displayName =
    user?.username ??
    player.name ??
    (player.ai ? i18n.site.aiNameLevelAiLevel('Pikafish', player.ai) : undefined) ??
    fallbackName ??
    i18n.site.anonymous;
  const seat =
    ctrl.variantKey === 'banqi' ? (color === 'red' ? 'First' : 'Second') : color === 'red' ? 'Red' : 'Black';
  const rating = ctrl.opts.explorer.showRatings
    ? (player.rank ?? metadata?.[seat + 'Rank'] ?? metadata?.[seat + 'Elo'] ?? player.rating)
    : undefined;
  const result = gameSideResult(ctrl, color);

  return hl(`div.study__player.study__player-${top ? 'top' : 'bot'}`, [
    hl('div.left', [
      result && hl(`${resultTag(result)}.result`, result),
      hl('span.info', [
        user?.title && userTitle(user),
        user
          ? hl('a.name', { attrs: { href: `/@/${encodeURIComponent(user.username)}` } }, displayName)
          : hl('span.name', displayName),
        rating !== undefined && hl('span.elo', rating === 'Unranked' ? i18n.site.unranked : String(rating)),
      ]),
    ]),
    materialDiffs[top ? 0 : 1],
    clocks?.[color === 'red' ? 0 : 1],
  ]);
}

export function renderGamePlayerBars(ctrl: AnalyseCtrl): VNode[] | undefined {
  if (ctrl.synthetic || ctrl.study) return undefined;
  const clocks = renderClocks(ctrl, selectGameClockPath(ctrl));
  const materialDiffs = renderMaterialDiffs(ctrl);
  return COLORS.map(color => renderRecordedPlayerBar(ctrl, color, clocks, materialDiffs));
}
