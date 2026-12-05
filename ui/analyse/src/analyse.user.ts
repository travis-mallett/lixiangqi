import type { AnalyseOpts } from '@/interfaces';

import makeBoot from './boot';
import makeStart from './start';
import { patch } from './view/util';

export { patch };

const start = makeStart(patch);
const boot = makeBoot(start);

export async function initModule({ mode, cfg }: { mode: 'userAnalysis' | 'replay'; cfg: AnalyseOpts }) {
  if (mode === 'replay') boot(cfg);
  else userAnalysis(cfg);
}

function userAnalysis(cfg: AnalyseOpts) {
  cfg.$side = $('.analyse__side').clone();
  cfg.socketSend = () => {};
  start(cfg);
}
