import assert from 'node:assert/strict';
import { test } from 'node:test';

import { VideoPlayer } from '../src/study/relay/videoPlayer';

test('broadcast video permits fullscreen on its credentialless player', async () => {
  const video = new VideoPlayer({ embed: 'https://player.twitch.tv/?channel=example' }, () => {});
  video.cover(document.createElement('div'));
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  const frame = document.querySelector<HTMLIFrameElement>('iframe#video-player')!;
  assert.equal(frame.allow, 'autoplay; fullscreen');
  assert(frame.hasAttribute('credentialless'));
  video.cover();
});
