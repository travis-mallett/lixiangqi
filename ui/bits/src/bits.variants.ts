import { appearanceAssets, boardDefinition, positionFromFen, type BoardPosition } from '@lixiangqi/board';

import { createXiangqiBoard, websiteBoardPresentation } from 'lib/board';
import { saveVariantAppearance, variantAppearance } from 'lib/variantAppearance';

import { mountJungleAppearance } from './jungleAppearance';

export function initModule(): void {
  for (const card of document.querySelectorAll<HTMLElement>('[data-catalogue-variant]')) {
    const variant = card.dataset.catalogueVariant!;
    const definition = boardDefinition(variant);
    const draw = (element: HTMLElement) => {
      if (element.dataset.mounted) return;
      const position: BoardPosition =
        variant === 'threeKingdoms'
          ? {
              board: variant,
              active: 'red',
              pieces: new Map(
                (JSON.parse(element.dataset.pieces!) as [string, string, string][]).map(
                  ([location, participant, role]) => [location, { face: 'up', participant, role }],
                ),
              ),
            }
          : positionFromFen(element.dataset.fen!, definition);
      createXiangqiBoard(element, position, websiteBoardPresentation({}, 'preview', 'red'), {
        mode: 'display',
      });
      element.dataset.mounted = 'true';
    };
    draw(card.querySelector<HTMLElement>('[data-large="false"]')!);
    if (variant !== 'jungle' && variant !== 'janggi') continue;
    const toggle = card.querySelector<HTMLButtonElement>('.variant-catalogue__details-toggle')!;
    const details = card.querySelector<HTMLElement>('.variant-catalogue__details')!;
    toggle.onclick = () => {
      details.hidden = !details.hidden;
      toggle.setAttribute('aria-expanded', String(!details.hidden));
      if (!details.hidden) draw(card.querySelector<HTMLElement>('[data-large="true"]')!);
    };
    if (variant === 'jungle') mountJungleAppearance(card);
    else mountJanggiAppearance(card);
  }
}

function mountJanggiAppearance(card: HTMLElement): void {
  const select = card.querySelector<HTMLSelectElement>('#janggi-style')!;
  const status = card.querySelector<HTMLElement>('[role="status"]')!;
  const assets = appearanceAssets('janggi');
  for (const board of assets.boards)
    for (const set of assets.pieceSets) {
      const label = set.key === assets.defaultPieces ? i18n.site.janggiHanja : i18n.site.janggiSymbols;
      select.add(new Option(board.name + ' · ' + label, board.key + '/' + set.key));
    }
  const refresh = () => {
    const saved = variantAppearance('janggi');
    select.value = saved.boardTheme + '/' + saved.pieceSet;
  };
  refresh();
  select.onchange = async () => {
    const [boardTheme, pieceSet] = select.value.split('/');
    select.disabled = true;
    try {
      await saveVariantAppearance('janggi', { boardTheme, pieceSet });
      status.textContent = '';
    } catch {
      status.textContent = i18n.site.appearanceSaveFailed;
    } finally {
      refresh();
      select.disabled = false;
    }
  };
}
