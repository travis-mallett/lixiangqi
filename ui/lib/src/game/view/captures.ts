import { boardLayout, pieceGeometry, standardXiangqi } from '@lixiangqi/board';

import { hl, type VNode } from '../../view/snabbdom';
import type { JieqiCapture } from '../jieqi';
import { jieqiRoleName } from '../roleName';
import { captureEngraving, captureRoles } from './captureEngraving';

// Reference image: 48px captured bodies / 76px board bodies. Both use the same artwork.
const capturedPieceRatio = 48 / 76;
const captureWidth =
  (100 * boardLayout(standardXiangqi.geometry).viewport.width * pieceGeometry.scale * capturedPieceRatio) /
  standardXiangqi.geometry.columns;

export interface CaptureLabels {
  capturedPieces: string;
  concealedPiece: string;
  roles: Record<string, string>;
}

interface CaptureGroup {
  role?: string | null;
  concealed: boolean;
  count: number;
}

export const websiteCaptureLabels = (): CaptureLabels => ({
  capturedPieces: i18n.site.capturedPieces,
  concealedPiece: i18n.site.concealedPiece,
  roles: Object.fromEntries(Object.keys(standardXiangqi.roles).map(role => [role, jieqiRoleName(role)])),
});

/** The caller supplies the visible ledger. Never infer a concealed capture from missing material. */
export function capturedPieces(
  captures: readonly JieqiCapture[],
  side: 'red' | 'black',
  ply: number,
  placement: 'top' | 'bottom',
  labels: CaptureLabels = websiteCaptureLabels(),
  assetUrl: (path: string) => string = site.asset.url,
): VNode {
  const groups = new Map<string, CaptureGroup>();
  for (const capture of captures) {
    if (capture.side !== side || capture.ply > ply) continue;
    const key = `${capture.role || '_'}:${capture.concealed}`;
    const group = groups.get(key);
    if (group) group.count++;
    else groups.set(key, { role: capture.role, concealed: capture.concealed, count: 1 });
  }
  return hl(
    `div.jieqi-captures.jieqi-captures--${placement}`,
    {
      attrs: {
        role: 'list',
        'aria-label': labels.capturedPieces,
        style: `--jieqi-capture-size: ${captureWidth}cqw`,
      },
    },
    [
      // Actual captures retain their original first-capture order and left alignment.
      // Empty references follow them, so an outline never displaces a captured piece.
      ...groups,
      ...captureRoles
        .filter(role => ![...groups.values()].some(capture => capture.role === role))
        .map<[string, CaptureGroup]>(role => [role, { role, concealed: false, count: 0 }]),
    ].map(([key, capture]) => {
      const role = capture.role && standardXiangqi.roles[capture.role];
      const label = role ? (labels.roles[capture.role!] ?? '') : labels.concealedPiece;
      return hl(
        'span.jieqi-captures__piece' + (role && capture.concealed ? '.jieqi-captures__piece--concealed' : ''),
        {
          key,
          attrs: {
            role: 'listitem',
            title: label,
            'aria-label': `${label} × ${capture.count}`,
            'data-count': capture.count,
          },
        },
        [
          capture.count === 0
            ? captureEngraving(standardXiangqi.roles[capture.role!], side, assetUrl)
            : hl(`piece.${role || '_'}-piece.${side === 'red' ? 'white' : 'black'}`, {
                attrs: { 'aria-hidden': 'true' },
              }),
          capture.count > 1 &&
            hl('span.jieqi-captures__count', { attrs: { 'aria-hidden': 'true' } }, String(capture.count)),
        ],
      );
    }),
  );
}
