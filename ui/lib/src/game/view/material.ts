import { h, type VNode } from 'snabbdom';

import { formatJanggiPoints, janggiPointsFromFen } from '../janggi';
import { getMaterialDiff, getScore, type MaterialDiffSide } from '../material';

function renderMaterialDiff(
  material: MaterialDiffSide,
  score: number,
  position: 'top' | 'bottom',
  color: 'red' | 'black',
): VNode {
  const children: VNode[] = [];
  let role: keyof MaterialDiffSide;
  for (role in material) {
    if (material[role] > 0) {
      const content: VNode[] = [];
      for (let i = 0; i < material[role]; i++) content.push(h(`mpiece.${color}.${role}`));
      children.push(h('div', content));
    }
  }
  if (score > 0) children.push(h('score', '+' + score));
  return h('div.material.material-' + position, children);
}

export function renderMaterialDiffs(
  showCaptured: boolean,
  bottomColor: 'red' | 'black',
  fen: FEN,
): [VNode, VNode] {
  const material = getMaterialDiff(showCaptured ? fen : '');
  const score = getScore(material) * (bottomColor === 'black' ? -1 : 1);
  const top = bottomColor === 'red' ? 'black' : 'red';
  const bottom = bottomColor;
  return [
    renderMaterialDiff(material[top], -score, 'top', top),
    renderMaterialDiff(material[bottom], score, 'bottom', bottom),
  ];
}

export function renderJanggiPoints(position: 'top' | 'bottom', side: 'cho' | 'han', points: number): VNode {
  const formatted = formatJanggiPoints(points);
  const label = side === 'cho' ? i18n.site.janggiCho : i18n.site.janggiHan;
  const accessible = `${label}: ${formatted}`;
  return h(
    `div.material.material-${position}.janggi-points.janggi-points--${side}`,
    {
      attrs: {
        title: accessible,
        'aria-label': accessible,
      },
    },
    [h('score.janggi-points__score', formatted)],
  );
}

export function renderJanggiPointsDiffs(bottomColor: 'red' | 'black', fen: FEN): [VNode, VNode] {
  const points = janggiPointsFromFen(fen);
  const topSide: 'cho' | 'han' = bottomColor === 'red' ? 'han' : 'cho';
  const bottomSide: 'cho' | 'han' = bottomColor === 'red' ? 'cho' : 'han';
  return [
    renderJanggiPoints('top', topSide, points[topSide]),
    renderJanggiPoints('bottom', bottomSide, points[bottomSide]),
  ];
}
