import type { VNode } from 'snabbdom';

import { pubsub } from 'lib/pubsub';
import { path as treePath } from 'lib/tree/tree';
import { modalIsOpen, snabDialog } from 'lib/view';

import type AnalyseCtrl from './ctrl';

export const keyToMouseEvent = (key: string, eventName: string, selector: string) =>
  window.site.mousetrap.bind(key, () =>
    $(selector).each(function (this: HTMLElement) {
      this.dispatchEvent(new MouseEvent(eventName));
    }),
  );

/** Only position/navigation shortcuts are active over a playing board. */
export function bindNotebookKeys(ctrl: AnalyseCtrl, settings: () => void) {
  const abort = new AbortController();
  let shiftOnly = false;
  const options = { capture: true, signal: abort.signal };
  document.addEventListener(
    'pointerdown',
    () => {
      shiftOnly = false;
    },
    options,
  );
  document.addEventListener(
    'keydown',
    event => {
      shiftOnly = false;
      if (
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        ctrl.notebook?.loading ||
        document.querySelector('dialog[open]') ||
        (event.target as Element)?.closest?.('input,textarea,select,[contenteditable=true]')
      )
        return;
      const key = event.key.toLowerCase();
      if (key === 'shift') {
        shiftOnly = !event.repeat;
        return;
      }
      if (event.shiftKey && key === 'i') ctrl.settings.set('inline', !ctrl.settings.inline);
      else if (event.shiftKey && ['arrowleft', 'k'].includes(key)) ctrl.navigate.previousBranch();
      else if (event.shiftKey && ['arrowright', 'j'].includes(key)) ctrl.navigate.nextBranch();
      else if (key === 'v') ctrl.settings.set('showVariationArrows', !ctrl.settings.showVariationArrows);
      else if (key === 'f') ctrl.flip();
      else if (key === '?' || key === 'h') settings();
      else if (/^[1-9]$/.test(key)) {
        const child = ctrl.visibleChildren()[Number(key) - 1];
        if (child) ctrl.userJumpIfCan(treePath.append(ctrl.path, child.id));
      } else return;
      event.stopImmediatePropagation();
      event.preventDefault();
      ctrl.redraw();
    },
    options,
  );
  document.addEventListener(
    'keyup',
    e => {
      if (
        e.key === 'Shift' &&
        shiftOnly &&
        !document.querySelector('dialog[open]') &&
        ctrl.fork.select('next')
      ) {
        ctrl.setAutoShapes();
        ctrl.redraw();
      }
      shiftOnly = false;
    },
    options,
  );
  return () => abort.abort();
}

export const bind = (ctrl: AnalyseCtrl, signal?: AbortSignal) => {
  addModifierKeyListeners(ctrl, signal);
  const kbd = signal ? window.site.mousetrap.scoped(signal) : window.site.mousetrap;
  kbd
    .bind(['left', 'k'], () => {
      ctrl.navigate.prev();
      ctrl.redraw();
    })
    .bind(['right', 'j'], () => {
      ctrl.navigate.next();
      ctrl.redraw();
    })
    .bind(['up', '0', 'home'], e => {
      if (e.key === 'ArrowUp' && ctrl.fork.select('prev')) ctrl.setAutoShapes();
      else ctrl.navigate.first();
      ctrl.redraw();
    })
    .bind(['down', '$', 'end'], e => {
      if (e.key === 'ArrowDown' && ctrl.fork.select('next')) ctrl.setAutoShapes();
      else ctrl.navigate.last();
      ctrl.redraw();
    })
    .bind('shift+c', () => {
      ctrl.showComments = !ctrl.showComments;
      ctrl.treeView.requestAutoScroll('smooth');
      ctrl.redraw();
    })
    .bind('shift+i', () => ctrl.settings.set('inline', !ctrl.settings.inline));
  kbd.bind('space', () => {
    const gb = ctrl.gamebookPlay();
    if (gb) gb.onSpace();
    else if (ctrl.practice || ctrl.retro?.isSolving()) return undefined;
    else if (ctrl.cevalEnabled()) ctrl.playBestMove();
    else if (ctrl.isCevalAllowed() && ctrl.ceval.analysable) ctrl.cevalEnabled(!ctrl.cevalEnabled());
  });

  kbd
    .bind('h', () => {
      ctrl.toggleActionMenu();
      ctrl.redraw();
    })
    .bind('f', ctrl.flip)
    .bind('?', () => {
      ctrl.keyboardHelp = !ctrl.keyboardHelp;
      if (ctrl.keyboardHelp) pubsub.emit('analysis.closeAll');
      ctrl.redraw();
    })
    .bind('l', () => {
      if (ctrl.isCevalAllowed() && ctrl.ceval.analysable) ctrl.cevalEnabled(!ctrl.cevalEnabled());
    })
    .bind('z', () => ctrl.settings.set('showStaticAnalysis', !ctrl.settings.showStaticAnalysis))
    .bind('a', () => ctrl.settings.set('showBestMoveArrows', !ctrl.settings.showBestMoveArrows))
    .bind('v', () => ctrl.settings.set('showVariationArrows', !ctrl.settings.showVariationArrows))
    .bind('x', () => ctrl.toggleThreatMode())
    .bind('e', () => {
      ctrl.toggleExplorer();
      ctrl.redraw();
    });
  kbd
    .bind(['shift+left', 'shift+k'], () => {
      ctrl.navigate.previousBranch();
      ctrl.redraw();
    })
    .bind(['shift+right', 'shift+j'], () => {
      ctrl.navigate.nextBranch();
      ctrl.redraw();
    })
    .bind('shift+down', () => {
      ctrl.userJumpIfCan(ctrl.idbTree.stepLine(ctrl.path, 'next'), true);
      ctrl.redraw();
    })
    .bind('shift+up', () => {
      ctrl.userJumpIfCan(ctrl.idbTree.stepLine(ctrl.path, 'prev'), true);
      ctrl.redraw();
    });

  for (let i = 1; i <= 9; i++) {
    kbd.bind(String(i), () => {
      if (ctrl.retro?.preventGoingToNextMove()) return;
      const child = ctrl.visibleChildren()[i - 1];
      if (child) {
        ctrl.userJumpIfCan(treePath.append(ctrl.path, child.id));
        ctrl.redraw();
      }
    });
  }

  //First explorer move
  kbd.bind('shift+space', () => {
    const move = document
      .querySelector('.explorer-box:not(.loading) tbody tr[data-uci]')
      ?.getAttribute('data-uci');
    if (move) ctrl.explorerMove(move);
  });
};

export function renderKeyboardHelpHtml(isStudy: boolean): string {
  const row = (keys: string, desc: string) => `<tr><td class="keys">${keys}</td><td>${desc}</td></tr>`;
  const studyRows = isStudy
    ? [
        row('<kbd>p</kbd> / <kbd>n</kbd>', `${i18n.study.prevChapter} / ${i18n.study.nextChapter}`),
        row('<kbd>d</kbd>', i18n.study.commentThisPosition),
        row('<kbd>g</kbd>', i18n.study.annotateWithGlyphs),
        row('<kbd>shift</kbd> + <kbd>s</kbd>', i18n.site.search),
        row('<kbd>shift</kbd> + <kbd>e</kbd>', i18n.study.editChapter),
        row('<kbd>shift</kbd> + <kbd>n</kbd>', i18n.study.newChapter),
      ].join('')
    : '';

  return $html`
    <div class="keyboard-help__content">
      <h2>${i18n.site.keyboardShortcuts}</h2>
      <table>
        <tbody>
          ${row('<kbd>←</kbd> / <kbd>→</kbd> (<kbd>k</kbd> / <kbd>j</kbd>)', `${i18n.site.previousMove} / ${i18n.site.nextMove}`)}
          ${row('<kbd>↑</kbd> / <kbd>↓</kbd>', `${i18n.site.firstPosition} / ${i18n.site.lastPosition}`)}
          ${row('<kbd>shift</kbd> + <kbd>←</kbd> / <kbd>→</kbd>', `${i18n.site.keyPreviousBranch} / ${i18n.site.keyNextBranch}`)}
          ${row('<kbd>1</kbd>–<kbd>9</kbd>', `${i18n.site.nextMove} / ${i18n.site.keyEnterOrExitVariation}`)}
          ${row('<kbd>shift</kbd>', i18n.site.keyCycleSelectedVariation)}
          ${row('<kbd>f</kbd>', i18n.site.flipBoard)}
          ${row('<kbd>l</kbd>', i18n.site.toggleLocalAnalysis)}
          ${row('<kbd>space</kbd>', i18n.site.seeBestMove)}
          ${row('<kbd>e</kbd>', i18n.site.openingExplorerAndTablebase)}
          ${row('<kbd>a</kbd>', i18n.preferences.showBestMoveArrows)}
          ${row('<kbd>v</kbd>', i18n.preferences.showVariationArrows)}
          ${row('<kbd>x</kbd>', i18n.site.showThreat)}
          ${row('<kbd>z</kbd>', i18n.preferences.showServerAnalysis)}
          ${row('<kbd>shift</kbd> + <kbd>i</kbd>', i18n.preferences.inlineNotation)}
          ${row('<kbd>h</kbd>', i18n.site.menu)}
          ${row('<kbd>?</kbd>', i18n.site.keyboardShortcuts)}
          ${studyRows}
        </tbody>
      </table>
    </div>`;
}

export const view = (ctrl: AnalyseCtrl): VNode =>
  snabDialog({
    class: 'help.keyboard-help',
    htmlText: renderKeyboardHelpHtml(!!ctrl.study),
    modal: true,
    easyClose: 'clickOutside',
    onClose() {
      ctrl.keyboardHelp = false;
      ctrl.redraw();
    },
  });

function addModifierKeyListeners(ctrl: AnalyseCtrl, signal?: AbortSignal) {
  let modifierOnly = false;

  window.addEventListener('mousedown', () => (modifierOnly = false), { capture: true, signal });

  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Shift' || e.key === 'Control') modifierOnly = !modifierOnly && !modalIsOpen();
      else modifierOnly = false;
    },
    { signal },
  );

  document.addEventListener(
    'keyup',
    e => {
      if (!modifierOnly) return;
      modifierOnly = false;
      if (modalIsOpen()) return;
      const isShift = e.key === 'Shift' && !document.activeElement?.classList.contains('mchat__say');

      if (isShift && ctrl.fork.select('next')) ctrl.setAutoShapes();
      else if (e.key === 'Control') ctrl.toggleDiscloseOf();
      ctrl.redraw();
    },
    { signal },
  );
}
