import { appearanceAssets } from '@lixiangqi/board';

import { jungleAnimalCallsEnabled, saveVariantAppearance, variantAppearance } from 'lib/variantAppearance';

export function mountJungleAppearance(card: HTMLElement): void {
  const styles = card.querySelector<HTMLSelectElement>('#jungle-style')!;
  const coordinates = card.querySelector<HTMLInputElement>('#jungle-coordinates')!;
  const calls = card.querySelector<HTMLInputElement>('#jungle-calls')!;
  const status = card.querySelector<HTMLElement>('[role="status"]')!;
  const assets = appearanceAssets('jungle');
  const boardNames: Record<string, string> = {
    'jungle-traditional': i18n.site.jungleTraditional,
    'jungle-hong-kong': i18n.site.jungleHongKong,
    'jungle-bamboo': i18n.site.jungleBamboo,
  };
  const pieceNames: Record<string, string> = {
    'jungle-characters': i18n.site.jungleCharacters,
    'jungle-emblems': i18n.site.jungleEmblems,
    'jungle-portraits': i18n.site.junglePortraits,
  };
  for (const board of assets.boards)
    for (const set of assets.pieceSets)
      styles.add(new Option(boardNames[board.key] + ' · ' + pieceNames[set.key], board.key + '/' + set.key));
  let current = variantAppearance('jungle');
  const refresh = () => {
    styles.value = current.boardTheme + '/' + current.pieceSet;
    coordinates.checked = current.coordinates ?? true;
    calls.checked = jungleAnimalCallsEnabled(current);
  };
  refresh();
  const save = async (setting: 'style' | 'calls' | 'coordinates') => {
    const [boardTheme, pieceSet] = styles.value.split('/');
    const next = {
      boardTheme,
      pieceSet,
      animalCalls: setting === 'calls' ? calls.checked : current.animalCalls,
      coordinates: setting === 'coordinates' ? coordinates.checked : current.coordinates,
    };
    styles.disabled = coordinates.disabled = calls.disabled = true;
    try {
      await saveVariantAppearance('jungle', next);
      current = next;
      status.textContent = '';
    } catch {
      status.textContent = i18n.site.appearanceSaveFailed;
    } finally {
      refresh();
      styles.disabled = coordinates.disabled = calls.disabled = false;
    }
  };
  styles.onchange = () => void save('style');
  coordinates.onchange = () => void save('coordinates');
  calls.onchange = () => void save('calls');
}
