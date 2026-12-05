import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

import type { FilterPickerVariant, PickerVariant } from '../src/view/variantChoices';

const choices = await import('../src/view/variantChoices');
let resolveOther: (value: PickerVariant | undefined) => void;
let lastAllowedOther: readonly PickerVariant[] | undefined;
mock.module(new URL('../src/view/variantChoices.ts', import.meta.url).href, {
  namedExports: {
    ...choices,
    chooseOtherVariant: (allowed?: readonly PickerVariant[]) => {
      lastAllowedOther = allowed;
      return new Promise(resolve => {
        resolveOther = resolve;
      });
    },
  },
});
const { VariantPicker } = await import('../src/view/variantPicker');
afterEach(() => document.body.replaceChildren());

test('main variants have symbols, divider headings, and keyboard selection', () => {
  let selected: string | undefined;
  const picker = new VariantPicker('xiangqi', value => (selected = value));
  document.body.append(picker.element);
  const options = [...picker.element.querySelectorAll<HTMLButtonElement>('[data-variant]')].filter(
    b => !b.hidden,
  );
  assert.deepEqual(
    options.map(b => b.dataset.variant),
    ['xiangqi', 'jieqi', 'banqi', 'minixiangqi'],
  );
  assert.deepEqual(
    options.map(b => b.querySelector('[data-icon]')!.getAttribute('data-icon')),
    ['帥', '揭', '暗', '迷'],
  );
  assert.ok(picker.element.querySelector('.variant-picker__divider'));
  options[0].focus();
  options[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.equal(document.activeElement, options[1]);
  options[1].click();
  assert.equal(selected, 'jieqi');
  assert.equal(document.activeElement, picker.button);
});

test('Other Variants changes only after a thumbnail is chosen; cancellation preserves the selection', async () => {
  const selected: string[] = [];
  const picker = new VariantPicker('manchu', value => selected.push(value));
  document.body.append(picker.element);
  const other = picker.element.querySelector<HTMLButtonElement>('.variant-picker__other')!;
  other.click();
  assert.deepEqual(selected, []);
  resolveOther(undefined);
  await Promise.resolve();
  assert.deepEqual(selected, []);
  other.click();
  resolveOther('threeKingdoms');
  await Promise.resolve();
  assert.deepEqual(selected, ['threeKingdoms']);
  other.click();
  picker.destroy();
  resolveOther('manchu');
  await Promise.resolve();
  assert.deepEqual(selected, ['threeKingdoms']);
});

test('Escape closes the picker without dismissing its containing dialog', () => {
  const picker = new VariantPicker('xiangqi', () => {});
  const parent = document.createElement('div');
  const parentKeydown = mock.fn();
  parent.addEventListener('keydown', parentKeydown);
  parent.append(picker.element);
  document.body.append(parent);
  const option = picker.element.querySelector<HTMLButtonElement>('[data-variant]')!;
  option.focus();
  const escape = new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  option.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(parentKeydown.mock.callCount(), 0);
  assert.equal(document.activeElement, picker.button);
  picker.destroy();
});

test('study variant picker supports All variants option and excludes Three Kingdoms', async () => {
  let selected: FilterPickerVariant | undefined;
  const picker = new VariantPicker<'all'>('all', value => (selected = value), {
    includeAll: true,
    excludeVariants: ['threeKingdoms'],
  });
  document.body.append(picker.element);
  const options = [...picker.element.querySelectorAll<HTMLButtonElement>('[data-variant]')].filter(
    b => !b.hidden,
  );
  assert.deepEqual(
    options.map(b => b.dataset.variant),
    ['all', 'xiangqi', 'jieqi', 'banqi', 'minixiangqi'],
  );
  const other = picker.element.querySelector<HTMLButtonElement>('.variant-picker__other')!;
  other.click();
  assert.deepEqual(lastAllowedOther, ['manchu', 'jungle', 'janggi']);
  resolveOther('manchu');
  await Promise.resolve();
  assert.equal(selected, 'manchu');
  picker.update('manchu');
  assert.equal(other.getAttribute('aria-selected'), 'true');
  picker.destroy();
});
