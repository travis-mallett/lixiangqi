import type { VNode } from 'snabbdom';

import {
  renderJanggiPointsDiffs,
  renderMaterialDiffs as renderXiangqiMaterialDiffs,
} from 'lib/game/view/material';

import type AnalyseCtrl from '@/ctrl';

export const renderMaterialDiffs = (ctrl: AnalyseCtrl): [VNode, VNode] =>
  ctrl.variantKey === 'janggi'
    ? renderJanggiPointsDiffs(ctrl.bottomColor(), ctrl.node.fen)
    : renderXiangqiMaterialDiffs(
        ctrl.variantKey !== 'banqi' && !!ctrl.data.pref.showCaptured,
        ctrl.bottomColor(),
        ctrl.node.fen,
      );
