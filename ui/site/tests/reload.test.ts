import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import type { RoundSocket } from '../../round/src/socket';
import TransientMove from '../../round/src/transientMove';
import { redirect, reload, unload } from '../src/reload';

test('round recovery preserves staged moves and resumes the requested redirect after confirmation', async () => {
  const navigate = mock.fn();
  const recover = mock.fn();
  Object.assign(globalThis, {
    location: {
      host: 'example.org',
      set href(href: string) {
        navigate(href);
      },
      assign: navigate,
    },
  });
  Object.assign(site, { unload });
  const move = new TransientMove({ recover } as unknown as RoundSocket);
  move.protectNavigation(true);
  unload.expected = true;
  await redirect('/next');
  reload();
  assert.equal(unload.expected, false);
  assert.equal(navigate.mock.callCount(), 0);
  assert.equal(recover.mock.callCount(), 2);
  const departing = new window.Event('beforeunload', { cancelable: true });
  window.dispatchEvent(departing);
  assert.equal(departing.defaultPrevented, true);

  // Submitting a staged move protects it again until the socket confirms it.
  move.protectNavigation(false);
  move.register();
  await Promise.resolve();
  assert.equal(navigate.mock.callCount(), 0);
  move.clear();
  await Promise.resolve();
  assert.deepEqual(
    navigate.mock.calls.map(call => call.arguments),
    [['//example.org/next']],
  );
  assert.equal(unload.expected, true);
  reload();
  assert.equal(navigate.mock.callCount(), 1);
  const settled = new window.Event('beforeunload', { cancelable: true });
  window.dispatchEvent(settled);
  assert.equal(settled.defaultPrevented, false);
});
