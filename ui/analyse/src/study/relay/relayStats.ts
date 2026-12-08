import { h } from 'snabbdom';

import { numberFormat } from 'lib/i18n';
import { onInsert } from 'lib/view';
import { json as xhrJson } from 'lib/xhr';

import { loading } from '../loading';
import type { RelayRound } from './interfaces';

type Data = {
  viewers: [number, number][];
  unique?: number;
};

export default class RelayStats {
  data?: Data;

  constructor(
    readonly round: RelayRound,
    private readonly redraw: Redraw,
  ) {}

  loadFromXhr = async () => {
    this.data = await xhrJson(`/broadcast/round/${this.round.id}/stats`);
    this.redraw();
    await site.asset.loadEsm('chart.relayStats', {
      init: {
        ...this.data,
        round: this.round,
      },
    });
  };
}

export const statsView = (ctrl: RelayStats) =>
  h(
    'div.relay-tour__stats',
    {
      class: { loading: !ctrl.data },
      hook: onInsert(() => ctrl.loadFromXhr()),
    },
    ctrl.data
      ? [
          ctrl.data.unique
            ? h('div.relay-tour__stats__unique.box', [
                ...i18n.broadcast.broadcastRoundViewerCount.asArray(
                  h('strong', numberFormat(ctrl.data.unique)),
                ),
              ])
            : null,
          h('div', [h('canvas')]),
        ]
      : [loading()],
  );
