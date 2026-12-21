import assert from 'node:assert/strict';
import { test } from 'node:test';

import { wrapImg } from '../src/view/markdownImgResizer';

test('an editor image preserves quotes, newlines and localized text as data', () => {
  const src = 'https://example.org/picture?caption="Red"';
  const alt = '紅方 "红方"\nRojo & <equipo>';
  const wrapped = wrapImg({ src, alt });
  const image = wrapped.querySelector('img')!;
  assert.equal(wrapped.querySelectorAll('img').length, 1);
  assert.equal(image.alt, alt);
  assert.equal(image.getAttribute('src'), src);
  assert.deepEqual(image.getAttributeNames().sort(), ['alt', 'src']);
  assert.equal(wrapped.textContent?.trim(), '');
});
