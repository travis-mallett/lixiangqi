import { hl, type VNode } from '../../view/snabbdom';

export const captureRoles: readonly string[] = [
  'general',
  'advisor',
  'elephant',
  'chariot',
  'horse',
  'cannon',
  'soldier',
];

/** The same neutral artwork and treatment mark empty slots in both capture trays. */
export function captureEngraving(
  letter: string,
  side: 'red' | 'black',
  assetUrl: (path: string) => string,
): VNode {
  return hl('img.capture-engraving', {
    attrs: {
      'aria-hidden': 'true',
      alt: '',
      src: assetUrl(`piece/default-wood/rail/${side === 'red' ? 'r' : 'b'}${letter.toUpperCase()}.svg`),
    },
  });
}
