import { playable } from 'lib/game';
import { eventuallySetupDefaultConnection, wsConnect, wsDestroy } from 'lib/socket';

import type { AnalyseApi, AnalyseOpts } from './interfaces';
import type { AnalyseSocketSend } from './socket';

export default function (start: (opts: AnalyseOpts) => AnalyseApi) {
  return function (cfg: AnalyseOpts) {
    const watchColor = cfg.data.player.color === 'red' ? 'white' : 'black';
    const socketUrl = cfg.socketUrl || `/watch/${cfg.data.game.id}/${watchColor}/v6`;
    cfg.$side = $('.analyse__side').clone();
    cfg.$underboard = $('.analyse__underboard').clone();

    let sendDelegate: AnalyseSocketSend | undefined;

    cfg.socketSend = ((event: any, ...args: any[]) => {
      sendDelegate?.(event, ...(args as [any]));
    }) as AnalyseSocketSend;

    const permanent = playable(cfg.data) || Boolean(cfg.chat);
    const analyse: AnalyseApi = start(cfg);
    cfg.watchAnalysis = active => {
      if (!permanent && !active) {
        if (sendDelegate) {
          sendDelegate = undefined;
          wsDestroy();
          eventuallySetupDefaultConnection();
        }
        return;
      }
      if (sendDelegate) return;
      sendDelegate = wsConnect(socketUrl, cfg.socketVersion ?? cfg.data.player.version ?? false, {
        params: {
          userTv: cfg.data.userTv?.id,
        },
        receive(t: string, d: any) {
          analyse.socketReceive(t, d);
        },
      }).send as AnalyseSocketSend;
    };

    cfg.watchAnalysis(Boolean(cfg.analysisInProgress));
  };
}
