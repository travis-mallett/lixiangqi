import { type NvuiContext, makeContext } from 'lib/nvui/xiangqi';

import type AnalyseCtrl from './ctrl';
import type { NvuiPlugin } from './interfaces';
import type * as studyDeps from './study/studyDeps';
import { renderNvui, initNvui } from './view/nvuiView';

export type AnalyseNvuiContext = NvuiContext &
  Readonly<{
    ctrl: AnalyseCtrl;
    deps?: typeof studyDeps;
  }>;

export function initModule(ctrl: AnalyseCtrl): NvuiPlugin {
  const ctx = makeContext<AnalyseNvuiContext>(
    {
      ctrl,
    },
    ctrl.redraw,
  );
  initNvui(ctx);
  return { render: deps => renderNvui({ ...ctx, deps }) };
}
