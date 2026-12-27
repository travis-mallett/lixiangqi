import { blurIfEscape, isComposing } from 'lib';

import type { KeyboardMoveHandler, Opts, ArrowKey } from '@/exports';
import { type Submit, makeSubmit } from '@/keyboardSubmit';

export function initModule(opts: Opts): KeyboardMoveHandler | undefined {
  if (opts.input.classList.contains('ready')) return;
  opts.input.classList.add('ready');

  const clear = makeClear(opts);
  const submit = makeSubmit(opts, clear);
  makeBindings(opts, submit, clear);

  // returns a function that is called when any move is played
  return (
    _fen: string,
    dests: ReadonlyMap<string, readonly string[]> | undefined,
    yourMove: boolean,
  ): void => {
    // Update canonical native move identities.
    opts.ctrl.legalMoves =
      dests && dests.size > 0
        ? Object.fromEntries(
            [...dests].flatMap(([from, destinations]) => destinations.map(to => [from + to, from + to])),
          )
        : null;
    // play a premove if it is available in the input
    setTimeout(() => {
      submit(opts.input.value, {
        isTrusted: true,
        yourMove,
      });
    }, 1);
  };
}

function makeClear(opts: Opts) {
  return () => {
    opts.input.value = '';
    opts.input.classList.remove('wrong');
    opts.input.setCustomValidity('');
    opts.ctrl.checker?.clear();
  };
}

function makeBindings(opts: Opts, submit: Submit, clear: () => void) {
  const arrowKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const;
  const isArrowKey = (v: string): v is ArrowKey => arrowKeys.includes(v as ArrowKey);

  site.mousetrap.bind('m', () => opts.input.focus());
  /* keypress doesn't cut it here;
   * at the time it fires, the last typed char
   * is not available yet. Reported by:
   * https://lixiangqi.org/forum/lichess-feedback/keyboard-input-changed-today-maybe-a-bug
   */
  let composingKey = false;
  opts.input.addEventListener('keyup', (e: KeyboardEvent) => {
    if (!e.isTrusted || composingKey || isComposing(e)) return;
    const v = (e.target as HTMLInputElement).value;
    if (v.includes('/')) {
      focusChat();
      clear();
    } else if (v === '' && e.key === 'Enter') opts.ctrl.confirmMove();
    else {
      opts.ctrl.checker?.press(e);
      submit(v, {
        force: e.key === 'Enter',
        isTrusted: true,
      });
    }
  });
  opts.input.addEventListener('keydown', (e: KeyboardEvent) => {
    composingKey = isComposing(e);
    if (composingKey) return;
    // prevent default on arrow keys: they only replay moves
    if (isArrowKey(e.key)) {
      opts.ctrl.arrowNavigate(e.key);
      e.preventDefault();
    } else blurIfEscape(e);
  });
  opts.input.addEventListener('focus', () => opts.ctrl.isFocused(true));
  opts.input.addEventListener('blur', () => opts.ctrl.isFocused(false));
}

function focusChat() {
  const chatInput = document.querySelector('.mchat .mchat__say') as HTMLInputElement;
  if (chatInput) chatInput.focus();
}
