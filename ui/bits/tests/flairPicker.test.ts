import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defer } from 'lib/async';
import { pubsub } from 'lib/pubsub';

test('flair pickers follow the active color scheme while mounted', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default });
  const ready = defer<void>();
  class Picker extends window.HTMLElement {
    private mounted = false;

    constructor({ theme }: { theme: string }) {
      super();
      this.dataset.theme = theme;
    }

    async connectedCallback() {
      await ready.promise;
      this.mounted = true;
    }

    update({ theme }: { theme: string }) {
      if (this.mounted) this.dataset.theme = theme;
    }
  }
  window.customElements.define('em-emoji-picker', Picker);
  const init = (options: unknown) => {
    assert.equal(options, undefined);
    return ready.promise;
  };
  t.mock.module('emoji-mart', { namedExports: { init, Picker } });
  const { initModule } = await import('../src/bits.flairPicker');
  const mount = async () => {
    const element = document.createElement('div');
    document.body.append(element);
    await initModule({ element, close: () => {}, onEmojiSelect: () => {} });
    return element.querySelector<HTMLElement>('em-emoji-picker')!;
  };

  document.body.dataset.uiTheme = 'system';
  document.body.dataset.colorScheme = 'light';
  const removed = await mount();
  const picker = await mount();
  assert.equal(picker.dataset.theme, 'light');
  document.body.dataset.uiTheme = 'wudang';
  document.body.dataset.colorScheme = 'dark';
  pubsub.emit('theme', 'dark');
  removed.remove();
  ready.resolve();
  await ready.promise;
  assert.equal(picker.dataset.theme, 'dark');
  assert.equal(removed.dataset.theme, 'light');
  document.body.dataset.uiTheme = 'wood';
  document.body.dataset.colorScheme = 'light';
  pubsub.emit('theme', 'light');
  await ready.promise;
  assert.equal(picker.dataset.theme, 'light');
});
