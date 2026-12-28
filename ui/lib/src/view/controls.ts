// no side effects allowed due to re-export by index.ts

import { h, type Hooks, type VNode, type Attrs, type On } from 'snabbdom';

import { escapeHtml, isComposing, toggle as baseToggle, type Toggle } from '@/index';
import { licon } from '@/licon';
import { onInsert } from '@/view/snabbdom';
import * as xhr from '@/xhr';

export function enter<E extends HTMLElement>(effect: (target: E) => void) {
  return (e: Event): void => {
    if (e instanceof KeyboardEvent && e.key === 'Enter' && !isComposing(e)) effect(e.target as E);
  };
}

/** A held Enter must not toggle repeatedly or activate a newly focused button. */
export function preventRepeatedEnter(e: KeyboardEvent): void {
  if (e.repeat && e.key === 'Enter' && e.target instanceof HTMLElement && e.target.tagName === 'BUTTON')
    e.preventDefault();
}

/** Give a clickable table row the keyboard activation of its declared role. */
export function activateRow(e: KeyboardEvent): void {
  const row = e.currentTarget;
  if (!(row instanceof HTMLElement) || row !== e.target) return;
  const role = row.getAttribute('role');
  if (role !== 'link' && role !== 'button') return;
  if (e.key !== 'Enter' && !(role === 'button' && e.key === ' ')) return;
  e.preventDefault();
  if (!e.repeat) row.click();
}

export function toggleBoxInit(): void {
  $('.toggle-box--toggle:not(.toggle-box--ready)').each(function (this: HTMLFieldSetElement) {
    const toggle = () => this.classList.toggle('toggle-box--toggle-off');
    $(this).addClass('toggle-box--ready').children('legend').on('click', toggle).on('keydown', enter(toggle));
  });
}

export function rangeConfig(read: () => number, write: (value: number) => void): Hooks {
  return {
    ...onInsert<HTMLInputElement>(el => {
      el.value = String(read());
      el.addEventListener('input', () => write(parseInt(el.value)));
      el.addEventListener('mouseout', () => el.blur());
    }),
    update: (_, v: VNode) => {
      (v.elm as HTMLInputElement).value = `${read()}`; // force redraw on external value change
    },
  };
}

export const boolPrefXhrToggle = (prefKey: string, val: boolean, effect: () => void = site.reload): Toggle =>
  baseToggle(val, async v => {
    await xhr.text(`/pref/${prefKey}`, { method: 'post', body: xhr.form({ [prefKey]: v ? '1' : '0' }) });
    effect();
  });

export function copyMeInput(content: string, opts: { inputAttrs?: Attrs; on?: On } = {}): VNode {
  return h('div.copy-me', [
    h('input.copy-me__target', {
      attrs: { spellcheck: 'false', ...opts.inputAttrs },
      props: { value: content },
      on: opts.on,
    }),
    h('button.copy-me__button.button.button-metal', {
      attrs: { 'data-icon': licon.Clipboard, title: i18n.site.copyToClipboard },
    }),
  ]);
}

export const addPasswordVisibilityToggleListener = (): void => {
  $('.password-wrapper').each(function (this: HTMLElement) {
    const $wrapper = $(this);
    const $button = $wrapper.find('.password-reveal');
    $button.on('click', (e: PointerEvent) => {
      e.preventDefault();
      const $input = $wrapper.find('input');
      const type = $input.attr('type') === 'password' ? 'text' : 'password';
      $input.attr('type', type);
      $button.toggleClass('revealed', type === 'text');
      $button.attr('aria-pressed', String(type === 'text'));
    });
  });
};

export const spinnerHtml = (): string =>
  `<div class="spinner" aria-label="${escapeHtml(i18n.site.spinnerLoading)}"></div>`;

export const spinnerVdom = (): VNode =>
  h('div.spinner', { attrs: { 'aria-label': i18n.site.spinnerLoading } });
