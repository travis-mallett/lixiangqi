import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defer } from '../src/async';
import { markdownPicfitRegex, wireMarkdownImgResizers, wrapImg } from '../src/view/markdownImgResizer';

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
test('Markdown and the editor use the full image ID even at the end of the query', () => {
  const origin = 'https://images.example.org';
  const path = origin + '/display?path=';
  const id = 'Abc_dE-f1234.webp';
  const matches = [
    ...`![River](${path}${id}) ![Invalid](${path}${id}x)`.matchAll(markdownPicfitRegex(origin)),
  ];
  assert.deepEqual(
    matches.map(m => [m[1], m[2], m[3]]),
    [['River', path + id, id]],
  );
});

test('rich text image resizing accepts current uploads and prefixed image IDs', async t => {
  const origin = 'https://images.example.org';
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    requests.push(url);
    return Response.json({ imageUrl: origin + '/resized.png' });
  });
  const images = window.HTMLImageElement.prototype;
  const oldImage = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  const oldDecode = Object.getOwnPropertyDescriptor(images, 'decode');
  t.after(() => {
    if (oldImage) Object.defineProperty(globalThis, 'Image', oldImage);
    else Reflect.deleteProperty(globalThis, 'Image');
    if (oldDecode) Object.defineProperty(images, 'decode', oldDecode);
    else Reflect.deleteProperty(images, 'decode');
  });
  Object.assign(globalThis, { Image: window.Image });
  images.decode = async () => {};
  for (const id of ['Abc_dE-f1234.webp', 'ublog:Abc_dE-f1234.png']) {
    const root = document.createElement('div');
    Object.defineProperty(root, 'clientWidth', { value: 640 });
    const img = new Image();
    img.src = origin + '/display?op=noop&path=' + id + '&sig=test';
    root.append(img);
    const resized = defer<string>();
    const wire = () =>
      wireMarkdownImgResizers({
        root,
        origin,
        designWidth: 640,
        update: { url: (_, url) => resized.resolve(url) },
      });
    await Promise.all([wire(), wire()]);
    const handle = root.querySelector<HTMLElement>('.resize-handle.right')!;
    handle.hasPointerCapture = () => false;
    for (const type of ['pointerdown', 'pointermove', 'pointerup'])
      handle.dispatchEvent(
        new window.MouseEvent(type, { clientX: type === 'pointerdown' ? 0 : 120, clientY: -20 }),
      );
    assert.equal(await resized.promise, origin + '/resized.png');
    assert.equal(requests.length, 1);
    assert.equal(requests.pop(), '/image-url/' + id + '?width=240');
  }
});
