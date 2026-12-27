import assert from 'node:assert/strict';
import { test } from 'node:test';

import topBar from '../src/topBar';

test('account confirmation pages without the site header can finish initialization', async () => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default });
  document.body.innerHTML = '<main id="main-wrap"><form method="post"></form></main>';
  assert.doesNotThrow(topBar);
});
