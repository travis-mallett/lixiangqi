import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

test('stream linking accepts only the pending provider and consumes the popup result once', async () => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  let channel: Channel;
  class Channel extends window.EventTarget {
    constructor() {
      super();
      channel = this;
    }
    set onmessage(listener: EventListener) {
      this.addEventListener('message', listener);
    }
    close = mock.fn();
  }
  Object.assign(globalThis, { $: cash.default, location: window.location, BroadcastChannel: Channel });
  mock.method(window, 'open', () => window);
  mock.module('../src/crop', { namedExports: { wireCropDialog() {} } });
  const { initModule } = await import('../src/bits.streamerEdit');
  document.body.innerHTML = `<main class="streamer-edit">
    <input id="form3-name" value="Example"><button class="approval-request-submit"></button>
    <div class="twitch-link-box"><button class="link" data-href="/streamer/twitch/oauth/link"></button></div>
    <div class="youtube-link-box"></div></main>`;
  initModule();
  const box = document.querySelector<HTMLElement>('.twitch-link-box')!;
  const start = () => box.querySelector('button')!.click();
  const url = 'https://www.twitch.tv/example';
  const result = (platform: string, origin = location.origin, source: Window | null = null) =>
    new window.MessageEvent('message', { origin, source, data: { ok: true, platform, result: url } });

  start();
  window.dispatchEvent(result('twitch'));
  window.dispatchEvent(result('twitch', 'https://other.example', window));
  channel!.dispatchEvent(result('youtube'));
  assert.equal(box.querySelector('a'), null);
  channel!.dispatchEvent(result('twitch'));
  assert.equal(box.querySelector('a')?.href, url);
  assert.equal(channel!.close.mock.callCount(), 1);
  window.dispatchEvent(result('twitch', location.origin, window));
  assert.equal(box.querySelectorAll('a').length, 1);

  start();
  window.dispatchEvent(result('twitch', location.origin, window));
  assert.equal(channel!.close.mock.callCount(), 1);
  assert.equal(box.querySelectorAll('a').length, 1);
});
