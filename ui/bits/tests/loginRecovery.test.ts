import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { defer } from 'lib/async';

test('a replaced login form can request and retry a second factor without losing the first step', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, FormData: window.FormData });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  t.mock.method(globalThis, 'requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  const posts: { data: FormData; response: ReturnType<typeof defer<Response>> }[] = [];
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    assert.equal(new URL(url).pathname, '/login');
    assert.equal(init.method?.toUpperCase(), 'POST');
    const response = defer<Response>();
    posts.push({ data: init.body as FormData, response });
    return response.promise;
  });

  const markup = (username: string) => `<main class="auth-login">
    <form class="form3" action="/login">
      <div class="one-factor">
        <div class="text-wrapper"><input name="username" value="${username}"><button type="button" class="text-clear"></button></div>
        <div class="password-wrapper"><input type="password" name="password"><button type="button" class="password-reveal"></button></div>
      </div>
      <div class="two-factor none"><input name="token"><p class="error none">Invalid code</p></div>
      <button class="submit">Sign in</button>
    </form>
  </main>`;
  document.body.innerHTML = markup('first');
  const { initModule } = await import('../src/bits.auth');
  initModule('login');
  const form = () => document.querySelector('form')!;
  const button = () => form().querySelector<HTMLButtonElement>('.submit')!;
  async function reject(text: string) {
    const count = posts.length;
    button().click();
    assert.equal(posts.length, count + 1);
    assert(button().disabled);
    button().click();
    assert.equal(posts.length, count + 1);
    const post = posts[count];
    post.response.resolve(new Response(text, { status: 400 }));
    await setImmediate();
    assert.equal(button().disabled, false);
    return post.data;
  }

  const initial = form();
  await reject(`<div>${markup('alice')}</div>`);
  assert(!initial.isConnected);
  const login = form();
  const user = login.querySelector<HTMLInputElement>('[name="username"]')!;
  assert.equal(user.value, 'alice');
  login.querySelector<HTMLButtonElement>('.text-clear')!.click();
  assert.equal(user.value, '');
  assert.equal(document.activeElement, user);
  user.value = 'alice';
  const password = login.querySelector<HTMLInputElement>('[name="password"]')!;
  password.value = 'local fixture';
  login.querySelector<HTMLButtonElement>('.password-reveal')!.click();
  assert.equal(password.type, 'text');

  const token = login.querySelector<HTMLInputElement>('[name="token"]')!;
  const error = login.querySelector('.two-factor .error')!;
  await reject('MissingTotpToken');
  assert.equal(login.querySelector<HTMLElement>('.one-factor')!.style.display, 'none');
  assert(!login.querySelector('.two-factor')!.classList.contains('none'));
  assert(error.classList.contains('none'));
  assert.equal(document.activeElement, token);

  token.value = 'invalid';
  const retry = await reject('InvalidTotpToken');
  assert.equal(retry.get('username'), 'alice');
  assert.equal(retry.get('password'), 'local fixture');
  assert.equal(retry.get('token'), 'invalid');
  assert.equal(token.value, '');
  assert.equal(document.activeElement, token);
  assert(!error.classList.contains('none'));
});
