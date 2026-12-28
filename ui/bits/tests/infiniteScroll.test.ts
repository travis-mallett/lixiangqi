import assert from 'node:assert/strict';
import { test } from 'node:test';

import { defer } from 'lib/async';

test('infinite scroll keeps the table pager cell intact while loading and still shows a list spinner', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, DOMParser: window.DOMParser });
  document.body.innerHTML = `
    <table><tbody class="infinite-scroll"><tr class="pager"><th><a href="/table">Next</a></th></tr></tbody></table>
    <div class="infinite-scroll"><div class="pager"><a href="/list">Next</a></div></div>`;
  for (const nav of document.querySelectorAll<HTMLElement>('.pager'))
    nav.getBoundingClientRect = () => new window.DOMRect(0, 10, 120, 30);

  const urls: string[] = [];
  const started = defer<void>();
  t.mock.module('lib/xhr', {
    namedExports: {
      text: (url: string) => {
        urls.push(new URL(url).pathname);
        if (urls.length === 2) started.resolve();
        return new Promise<string>(() => {});
      },
    },
  });
  t.mock.module('lib/view', { namedExports: { spinnerHtml: () => '<div class="spinner"></div>' } });
  const { initModule } = await import('../src/bits.infiniteScroll');
  initModule();
  await started.promise;

  assert.deepEqual(urls, ['/table', '/list']);
  assert.equal(document.querySelector('tr.pager')?.firstElementChild?.tagName, 'TH');
  assert.equal(document.querySelector('tr.pager .spinner'), null);
  assert.ok(document.querySelector('div.pager .spinner'));
});
