import { MoveLookup } from 'lib/nvui/moveLookup';
import { type NvuiContext, makeContext } from 'lib/nvui/xiangqi';

import type AnalyseCtrl from './ctrl';
import type { NvuiPlugin } from './interfaces';
import type * as studyDeps from './study/studyDeps';
import { renderNvui, initNvui } from './view/nvuiView';

export type AnalyseNvuiContext = NvuiContext &
  Readonly<{
    ctrl: AnalyseCtrl;
    lookup: MoveLookup;
    deps?: typeof studyDeps;
  }>;

export function initModule(ctrl: AnalyseCtrl): NvuiPlugin {
  const ctx = makeContext<AnalyseNvuiContext>(
    {
      ctrl,
      lookup: new MoveLookup(),
    },
    ctrl.redraw,
  );
  initNvui(ctx);
  return { render: deps => renderNvui({ ...ctx, deps }) };
}
