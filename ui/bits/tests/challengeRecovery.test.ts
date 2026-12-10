import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

test('a waiting challenge recovers after a disconnect without interrupting an acceptance POST', async () => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, location: window.location });
  Object.assign(window, { matchMedia: globalThis.matchMedia });
  let reconnect!: () => void;
  mock.module('lib/socket', {
    namedExports: {
      wsConnect(_url: string, _version: number, settings: { onReconnect(): void }) {
        reconnect = settings.onReconnect;
      },
      wsSend() {},
    },
  });
  mock.module('lib/view/userComplete', { namedExports: { userComplete() {} } });
  const reload = mock.fn();
  Object.assign(site, { reload });
  document.body.innerHTML = '<main class="challenge-page"><form class="accept"></form></main>';
  const { initModule } = await import('../src/bits.challengePage');
  initModule({
    xhrUrl: '/challenge/round001',
    owner: false,
    data: { challenge: { id: 'round001' }, socketVersion: 2 },
  });
  assert.equal(reload.mock.callCount(), 0);
  reconnect();
  assert.equal(reload.mock.callCount(), 1);
  document.querySelector('form')!.dispatchEvent(new window.Event('submit', { cancelable: true }));
  reconnect();
  assert.equal(reload.mock.callCount(), 1);
});
