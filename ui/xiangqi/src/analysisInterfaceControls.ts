import type { BoardView } from '@lixiangqi/board';

import { dispatchChessgroundResize } from 'lib/boardResize';
import type { MoveTreeView } from 'lib/treeView';
import { domDialog, type Dialog } from 'lib/view';

import {
  applyInterfaceSettingsClasses,
  INTERFACE_SETTINGS_KEY,
  type InterfaceSettings,
} from './analysisSettings';

interface Options {
  page: HTMLElement;
  eval: HTMLElement;
  ground: BoardView;
  treeView: Pick<MoveTreeView, 'render'>;
  perspectives?: readonly string[];
  share?: () => void;
  edit?: () => void;
  fenInput: HTMLTextAreaElement;
  saveStatus: HTMLElement;
  settings: () => InterfaceSettings;
  fixedSettings?: Partial<InterfaceSettings>;
  updateSettings: (settings: InterfaceSettings) => void;
  currentFen: () => string;
  loadFen: (fen: string) => void;
  renderBoardOverlays: () => void;
}

export function bindAnalysisInterfaceControls(options: Options): void {
  const panel = requiredElement('#xiangqi-interface-settings');
  const panelButton = requiredElement<HTMLButtonElement>('#xiangqi-interface-settings-button');

  const persist = (): void => {
    localStorage.setItem(INTERFACE_SETTINGS_KEY, JSON.stringify(options.settings()));
  };
  const apply = (): void => {
    applyInterfaceSettingsClasses({ ...options.settings(), ...options.fixedSettings }, options.page);
  };
  const settleLayout = (): void => {
    requestAnimationFrame(() => dispatchChessgroundResize());
    window.setTimeout(() => dispatchChessgroundResize(), 220);
  };

  const panelHome = panel.parentElement!;
  let dialog: Dialog | undefined;
  let opening = false;
  const close = (): void => dialog?.close();
  const open = (): void => {
    if (dialog || opening) return;
    opening = true;
    void domDialog({
      class: 'xiangqi-interface-settings-modal',
      append: [{ node: panel }],
      modal: true,
      show: true,
      noCloseButton: true,
      easyClose: 'clickOutside',
      attrs: { dialog: { 'aria-labelledby': 'xiangqi-interface-settings-title' } },
      onShow: opened => {
        dialog = opened;
        opening = false;
        panel.hidden = false;
        panelButton.setAttribute('aria-expanded', 'true');
        requiredElement<HTMLButtonElement>('#xiangqi-interface-settings-close').focus();
      },
      onClose: () => {
        panel.hidden = true;
        panelHome.append(panel);
        panelButton.setAttribute('aria-expanded', 'false');
        dialog = undefined;
      },
    });
  };
  panelButton.addEventListener('click', open);
  requiredElement('#xiangqi-interface-settings-close').addEventListener('click', close);

  requiredElement('#xiangqi-flip').addEventListener('click', () => {
    const perspectives = options.perspectives ?? ['red', 'black'];
    const index = perspectives.indexOf(options.ground.getPresentation().perspective);
    options.ground.setPresentation({
      ...options.ground.getPresentation(),
      perspective: perspectives[(index + 1) % perspectives.length],
    });
    options.renderBoardOverlays();
  });
  requiredElement('#xiangqi-edit-position').addEventListener('click', () => {
    close();
    if (options.edit) return options.edit();
    options.fenInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    options.fenInput.focus({ preventScroll: true });
    options.fenInput.select();
  });
  requiredElement('#xiangqi-continue-here').addEventListener('click', () => {
    const fen = options.currentFen();
    close();
    options.loadFen(fen);
  });
  requiredElement('#xiangqi-share-position').addEventListener('click', () => {
    if (options.share) {
      options.share();
      close();
      return;
    }
    const url = new URL(location.href);
    url.searchParams.set('fen', options.currentFen());
    void navigator.clipboard.writeText(url.toString());
    options.saveStatus.textContent = i18n.site.analysisPositionLinkCopied;
    close();
  });

  type InterfaceToggle = Exclude<keyof InterfaceSettings, 'notationLayout'>;
  const controls: Array<[string, InterfaceToggle]> = [
    ['#xiangqi-setting-inline', 'inline'],
    ['#xiangqi-setting-annotations', 'annotations'],
    ['#xiangqi-setting-gauge', 'gauge'],
    ['#xiangqi-setting-lock-panels', 'lockPanels'],
    ['#xiangqi-setting-best-arrow', 'bestArrow'],
    ['#xiangqi-setting-variation-arrows', 'variationArrows'],
    ['#xiangqi-setting-coordinates', 'coordinates'],
  ];
  controls.forEach(([selector, key]) => {
    const input = requiredElement<HTMLInputElement>(selector);
    if (options.fixedSettings?.[key] !== undefined) {
      input.closest<HTMLElement>('label')!.hidden = true;
      return;
    }
    input.checked = options.settings()[key];
    input.addEventListener('change', () => {
      options.updateSettings({ ...options.settings(), [key]: input.checked });
      persist();
      apply();
      if (key === 'gauge') settleLayout();
      options.ground.setPresentation({
        ...options.ground.getPresentation(),
        coordinates: options.settings().coordinates,
      });
      options.renderBoardOverlays();
    });
  });

  panel.querySelectorAll<HTMLInputElement>('input[name="xiangqi-notation-layout"]').forEach(input => {
    if (options.fixedSettings?.notationLayout) {
      input.closest<HTMLElement>('.xiangqi-setting-radios')!.hidden = true;
      return;
    }
    input.checked = input.value === options.settings().notationLayout;
    input.addEventListener('change', () => {
      if (!input.checked || (input.value !== 'two-column' && input.value !== 'compact')) return;
      options.updateSettings({ ...options.settings(), notationLayout: input.value });
      persist();
      apply();
      options.treeView.render();
    });
  });
  apply();
}

function requiredElement<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing Xiangqi analysis element: ${selector}`);
  return element;
}
