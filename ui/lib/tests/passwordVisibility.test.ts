import assert from 'node:assert/strict';
import { test } from 'node:test';

test('toggling a password keeps focus and pressed state on the reveal button', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default });
  const { addPasswordVisibilityToggleListener } = await import('../src/view/controls');
  const wrapper = document.createElement('div');
  wrapper.className = 'password-wrapper';
  const input = document.createElement('input');
  input.type = 'password';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'password-reveal';
  button.setAttribute('aria-pressed', 'false');
  wrapper.append(input, button);
  document.body.append(wrapper);
  t.after(() => wrapper.remove());

  addPasswordVisibilityToggleListener();
  button.focus();
  for (const reveal of [true, false]) {
    button.click();
    assert.equal(input.type, reveal ? 'text' : 'password');
    assert.equal(button.getAttribute('aria-pressed'), String(reveal));
    assert.equal(document.activeElement, button);
  }
});
