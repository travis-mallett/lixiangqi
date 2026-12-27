import assert from 'node:assert/strict';
import { test } from 'node:test';

import { initModule } from '../src/bits.passwordComplexity';

test('the password meter scores existing input, common words and site names, then clears', () => {
  const form = document.createElement('form');
  form.innerHTML = `<input type="password" id="new-password">
    <div class="password-complexity-meter"><i></i><i></i><i></i><i></i></div>`;
  document.body.append(form);
  try {
    const input = form.querySelector('input')!;
    const colors = () => Array.from(form.querySelectorAll('i'), bar => bar.style.backgroundColor);
    input.value = 'Maple/92 雪cabin-XQ!r7';
    initModule(input.id);
    assert.deepEqual(colors(), ['green', 'green', 'green', 'green']);
    for (const value of ['password', 'lixiangqi.com', '']) {
      input.value = value;
      input.dispatchEvent(new window.Event('input'));
      assert.deepEqual(colors(), ['', '', '', '']);
    }
  } finally {
    form.remove();
  }
});
