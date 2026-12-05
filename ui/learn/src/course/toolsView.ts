import type { BoardPosition } from '@lixiangqi/board';
import { h, type VNode } from 'snabbdom';

import type { RunCtrl } from './runCtrl';

export function courseToolsView(ctrl: RunCtrl, position?: BoardPosition): VNode | null {
  const tools = ctrl.course.tools;
  if (!tools) return null;

  const sections: VNode[] = [];
  const recordedMoves = [...(ctrl.level.history ?? []), ...ctrl.playedMoves];
  if (tools.showMoveRecord && recordedMoves.length > 0) {
    const fields = ctrl.level.fen.split(' ');
    const initialPly = (Math.max(1, Number(fields[5]) || 1) - 1) * 2 + (fields[1] === 'b' ? 1 : 0);
    sections.push(
      h('details.learn-tool.learn-tool--moves', { key: `${ctrl.level.key}-moves` }, [
        h('summary', i18n.site.movesPlayed),
        h(
          'ol.learn-tool__moves',
          recordedMoves.map((move, index) => {
            const ply = initialPly + index;
            const black = ply % 2 === 1;
            return h('li', [
              h('span', `${Math.floor(ply / 2) + 1}. ${black ? i18n.site.black : i18n.site.red}`),
              h('code', move),
            ]);
          }),
        ),
      ]),
    );
  }

  if (tools.ranks) {
    const openByDefault = ctrl.level.defaultOpenTool === tools.ranks.id;
    sections.push(
      h(
        'details.learn-tool.learn-tool--ranks',
        { key: `${ctrl.level.key}-${tools.ranks.id}`, attrs: { open: openByDefault } },
        [
          h('summary', tools.ranks.title),
          h(
            'ol.learn-tool__ranks',
            tools.ranks.items.map(item =>
              h('li', [
                h('img', { attrs: { src: item.icon(), alt: '', width: 28, height: 28 } }),
                h('span', `${item.rank} · ${item.name}`),
              ]),
            ),
          ),
        ],
      ),
    );
  }

  if (tools.boardKey) {
    const keyTool = tools.boardKey;
    const renderFeature = (squares: string[], label: string, text = squares.join(' · ')) => {
      const active =
        ctrl.highlightedSquares.length === squares.length && ctrl.highlightedSquares[0] === squares[0];
      return h(
        'button.button-empty.learn-tool__feature',
        {
          attrs: {
            type: 'button',
            'aria-pressed': String(active),
            'aria-label': `${label} · ${text}`,
          },
          on: {
            click: () => ctrl.toggleHighlightedSquares(squares),
          },
        },
        text,
      );
    };
    sections.push(
      h(
        'details.learn-tool.learn-tool--key',
        {
          key: `${ctrl.level.key}-${keyTool.id}`,
          on: {
            toggle: (event: Event) => {
              if (!(event.target as HTMLDetailsElement).open) ctrl.clearHighlightedSquares();
            },
          },
        },
        [
          h('summary', keyTool.title),
          h('table.learn-tool__table', [
            h(
              'thead',
              h('tr', [h('td'), ...keyTool.sides.map(side => h('th', { attrs: { scope: 'col' } }, side))]),
            ),
            h(
              'tbody',
              keyTool.rows.map(row =>
                h('tr', [
                  h('th', { attrs: { scope: 'row' } }, row.label),
                  h('td', renderFeature(row.red, `${keyTool.sides[0]} · ${row.label}`)),
                  h('td', renderFeature(row.black, `${keyTool.sides[1]} · ${row.label}`)),
                ]),
              ),
            ),
          ]),
          h(
            'dl.learn-tool__dl',
            keyTool.groups.flatMap(group => [
              h('dt', group.label),
              h(
                'dd',
                group.items.map(item => renderFeature(item.squares, group.label, item.label)),
              ),
            ]),
          ),
        ],
      ),
    );
  }

  if (tools.pieceNames && tools.positionsTitle && position) {
    const pieces = [...position.pieces];
    const sides = [
      ['red', i18n.site.red],
      ['black', i18n.site.black],
    ] as const;
    sections.push(
      h('details.learn-tool.learn-tool--positions', { key: `${ctrl.level.key}-positions` }, [
        h('summary', tools.positionsTitle),
        h(
          'dl.learn-tool__dl',
          sides.flatMap(([side, sideLabel]) => [
            h('dt', sideLabel),
            h(
              'dd',
              pieces
                .flatMap(([square, piece]) =>
                  piece.face === 'up' && piece.participant === side
                    ? [`${tools.pieceNames![piece.role] ?? piece.role} ${square}`]
                    : [],
                )
                .join(' · '),
            ),
          ]),
        ),
      ]),
    );
  }

  return sections.length ? h('div.learn-tools', sections) : null;
}
