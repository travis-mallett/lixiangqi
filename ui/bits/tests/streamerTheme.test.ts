import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pubsub } from 'lib/pubsub';

test('Twitch chat tracks the effective theme and preserves its parent domain', async () => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, location: window.location });
  const { initModule } = await import('../src/bits');
  const chat = document.createElement('iframe');
  const src = 'https://twitch.tv/embed/example/chat?parent=lixiangqi.org';
  chat.dataset.twitchChat = src;
  document.body.append(chat);
  document.body.dataset.colorScheme = 'dark';
  initModule({ fn: 'streamer' });
  assert.equal(chat.src, src + '&darkpopout');
  const firstDocument = chat.contentDocument;
  pubsub.emit('theme', 'dark');
  assert.equal(chat.contentDocument, firstDocument);
  document.body.dataset.colorScheme = 'light';
  pubsub.emit('theme', 'light');
  assert.equal(chat.src, src);
});
