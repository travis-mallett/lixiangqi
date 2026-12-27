import assert from 'node:assert/strict';
import { before, test } from 'node:test';

before(async () => {
  Object.assign(site, { load: Promise.resolve() });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  Object.assign(globalThis, { location: window.location });
  document.body.innerHTML = ['', 'data-attachment-dest="forum"']
    .map(
      dest => `
    <form ${dest}>
      <div class="markdown-textarea">
        <button type="button" class="write"></button>
        <button type="button" class="preview"></button>
        <textarea></textarea>
        <div class="comment-preview"></div>
      </div>
    </form>`,
    )
    .join('');
  await import('../src/bits.markdownTextarea');
});

for (const [index, mode] of ['ordinary', 'forum'].entries()) {
  async function preview(value: string) {
    const form = document.forms[index];
    form.querySelector('textarea')!.value = value;
    form.querySelector<HTMLButtonElement>('.preview')!.click();
    await Promise.resolve();
    const output = form.querySelector<HTMLElement>('.comment-preview')!;
    assert.ok(output.textContent);
    return output;
  }

  test(`${mode} previews reveal an invalid draft for correction`, async () => {
    const output = await preview('Unfinished draft');
    const form = document.forms[index];
    const input = form.querySelector('textarea')!;
    input.setCustomValidity('Unfinished');
    try {
      assert.equal(input.checkValidity(), false);
      assert.equal(document.activeElement, input);
      assert.ok(form.querySelector('.write.active'));
      assert.ok(output.classList.contains('none'));
      assert.equal(input.value, 'Unfinished draft');
    } finally {
      input.setCustomValidity('');
    }
  });

  test(`${mode} previews show HTML as text`, async () => {
    const output = await preview(
      '<form><img src="/pic"><iframe></iframe><style>p{}</style><svg></svg><script>test</script></form>',
    );
    assert.equal(output.querySelector('form, img, iframe, style, svg, script'), null);
    assert.ok(output.textContent.includes('<form>'));
  });

  test(`${mode} previews escape inline HTML and quoted image labels`, async () => {
    const output = await preview(
      'Note <code><span>example</span></code> [<b>guide</b>](/study) ![a "quoted" caption](/photo.png)',
    );
    assert.equal(output.querySelector('code, span, b, [quoted]'), null);
    assert.equal(output.querySelector('a')?.textContent, '<b>guide</b>');
    const photo = output.querySelector('img');
    assert.equal(photo?.alt ?? output.querySelectorAll('a')[1]?.textContent, 'a "quoted" caption');
  });

  test(`${mode} previews keep unsupported destinations as text`, async () => {
    for (const url of [
      ' JaVaScRiPt:void ',
      'dAta:text/plain,example',
      'vbscript:example',
      'file:/example',
      '//example.com/p',
      '/\\example.com/p',
      'javascript&#58;void',
      'https:example.com',
    ]) {
      const output = await preview(`[label](${url}) ![photo](${url})`);
      assert.equal(output.querySelector('[href], [src]'), null, output.innerHTML);
      assert.match(output.textContent, /label.*photo/);
    }
  });

  test(`${mode} previews keep supported links and respect forum image settings`, async () => {
    const output = await preview(
      '[**Guide**](/study) [Site](example.com/page) ![photo](https://example.com/p.png)',
    );
    const links = output.querySelectorAll('a');
    assert.equal(links[0].pathname, '/study');
    assert.equal(links[0].querySelector('strong')?.textContent, 'Guide');
    assert.equal(links[1].href, 'https://example.com/page');
    for (const link of links) assert.equal(link.rel, 'nofollow noreferrer');
    if (mode === 'forum') {
      assert.equal(links[2].href, 'https://example.com/p.png');
      assert.equal(output.querySelector('img'), null);
    } else assert.equal(output.querySelector('img')?.src, 'https://example.com/p.png');
  });
}
