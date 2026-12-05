import type { BoardPosition, BoardView } from '@lixiangqi/board';

import { createXiangqiBoard, websiteBoardPresentation, xiangqiPosition } from '../board';
import { JANGGI_START_FEN } from '../game/janggi';
import { JUNGLE_START_FEN } from '../game/jungle';
import { MANCHU_START_FEN } from '../game/manchu';
import { licon } from '../licon';
import { domDialog } from './dialog';

export type PickerVariant =
  | 'xiangqi'
  | 'jieqi'
  | 'banqi'
  | 'minixiangqi'
  | 'jungle'
  | 'janggi'
  | 'manchu'
  | 'threeKingdoms'
  | 'fromPosition';
export type FilterPickerVariant = PickerVariant | 'all';
export const mainVariants: PickerVariant[] = ['xiangqi', 'jieqi', 'banqi', 'minixiangqi'];
export const otherVariants: PickerVariant[] = ['manchu', 'threeKingdoms', 'jungle', 'janggi'];

const variantSymbols: Record<string, string> = {
  xiangqi: '帥',
  jieqi: '揭',
  banqi: '暗',
  minixiangqi: '迷',
  jungle: '獸',
  manchu: '旗',
  janggi: '장',
  threeKingdoms: '三',
  fromPosition: '帥',
};

export function variantSymbol(variant: string): string | undefined {
  return variantSymbols[variant];
}

export function variantLabel(variant: FilterPickerVariant): string {
  return {
    all: i18n.site.allVariants,
    xiangqi: i18n.site.xiangqi,
    jieqi: i18n.site.jieqiPickerLabel,
    banqi: i18n.site.banqiPickerLabel,
    minixiangqi: i18n.site.miniXiangqi,
    jungle: i18n.site.jungleChess,
    janggi: i18n.site.janggi,
    manchu: i18n.site.manchu,
    threeKingdoms: i18n.site.threeKingdoms,
    fromPosition: i18n.site.customPosition,
  }[variant];
}

export function variantContent(variant: FilterPickerVariant): DocumentFragment {
  const content = document.createDocumentFragment();
  const icon = document.createElement('span');
  icon.dataset.icon = variant === 'all' ? licon.StudyBoard : variantSymbols[variant];
  icon.setAttribute('aria-hidden', 'true');
  const name = document.createElement('span');
  name.textContent = variantLabel(variant);
  content.append(icon, name);
  return content;
}

/** Loading the three-player rules is deferred until this user-requested chooser opens. */
async function initialPosition(variant: PickerVariant): Promise<BoardPosition> {
  if (variant === 'jungle') return xiangqiPosition(JUNGLE_START_FEN);
  if (variant === 'janggi') return xiangqiPosition(JANGGI_START_FEN);
  if (variant === 'manchu') return xiangqiPosition(MANCHU_START_FEN);
  const { ThreeKingdoms: rules } = await import(site.asset.url('three-kingdoms-engine/main.js'));
  const state = rules.diagram(rules.initial()) as {
    turn: string;
    pieces: { location: string; army: string; role: string }[];
  };
  return {
    board: 'threeKingdoms',
    active: state.turn,
    pieces: new Map(state.pieces.map(p => [p.location, { face: 'up', participant: p.army, role: p.role }])),
  };
}

export async function chooseOtherVariant(
  allowed: readonly PickerVariant[] = otherVariants,
  signal?: AbortSignal,
): Promise<PickerVariant | undefined> {
  if (signal?.aborted) return undefined;
  const available = otherVariants.filter(v => allowed.includes(v));
  if (!available.length) return undefined;
  const content = document.createElement('div');
  const title = document.createElement('h2');
  title.id = 'other-variant-choices-title';
  title.textContent = i18n.site.otherVariants;
  const choices = document.createElement('div');
  choices.className = 'variant-choices';
  content.style.setProperty('--variant-count', String(available.length));
  const boards: BoardView[] = [];
  const mounts: (() => void)[] = [];
  content.append(title, choices);
  for (const variant of available) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'variant-choices__choice';
    button.dataset.variant = variant;
    button.setAttribute('aria-label', variantLabel(variant));
    const preview = document.createElement('span');
    preview.className = 'variant-choices__board';
    preview.setAttribute('aria-hidden', 'true');
    const frame = document.createElement('span');
    frame.className = 'variant-choices__preview';
    frame.inert = true;
    frame.append(preview);
    const name = document.createElement('span');
    name.className = 'variant-choices__name';
    name.append(variantContent(variant));
    button.append(frame, name);
    choices.append(button);
    mounts.push(() => {
      void initialPosition(variant)
        .then(position => {
          if (preview.isConnected) {
            boards.push(
              createXiangqiBoard(preview, position, websiteBoardPresentation({}, 'preview'), {
                mode: 'display',
              }),
            );
            preview.setAttribute('aria-hidden', 'true');
          }
        })
        .catch(() => {
          preview.classList.add('variant-choices__unavailable');
          preview.textContent = '!';
        });
    });
  }
  let onAbort: (() => void) | undefined;
  const dialog = await domDialog({
    class: 'variant-choices-dialog',
    append: [{ node: content }],
    modal: true,
    easyClose: 'clickOutside',
    show: true,
    attrs: { dialog: { 'aria-labelledby': title.id } },
    focus: '[data-variant]',
    actions: {
      selector: '[data-variant]',
      listener: (event, dialog) => dialog.close((event.currentTarget as HTMLElement).dataset.variant),
    },
    onShow: dlg => {
      if (signal?.aborted) {
        dlg.close('cancel');
        return;
      }
      onAbort = () => dlg.close('cancel');
      signal?.addEventListener('abort', onAbort, { once: true });
      mounts.forEach(mount => mount());
    },
    onClose: () => {
      if (onAbort) signal?.removeEventListener('abort', onAbort);
      boards.forEach(board => board.destroy());
    },
  });
  return available.find(v => v === dialog.returnValue);
}
