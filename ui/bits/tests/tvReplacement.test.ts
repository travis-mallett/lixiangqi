import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';

import { defer } from 'lib/async';
import { pubsub } from 'lib/pubsub';

const card = (id: string, ended = false) =>
  `<a class="mini-game" href="/${id}/black">${ended ? '<span class="mini-game__result">1-0</span>' : ''}</a>`;

test('simultaneous TV finishes serialize replacements, exclude fresh games and recover from a failed request', async t => {
  const cash = await import('../../../public/javascripts/vendor/cash.min.js');
  Object.assign(globalThis, { $: cash.default, DOMParser: window.DOMParser });
  Object.assign(site, { load: Promise.resolve() });
  document.body.innerHTML = `<main class="tv-games" data-rel="https://tv.test/replace/gameId">
    <div class="tv-current">${card('game0001', true)}${card('game0002')}${card('game0003')}</div>
    <div class="tv-recent">${card('archived', true)}</div></main>`;
  const displayed = () => Array.from(document.querySelectorAll('.tv-current a'), a => a.getAttribute('href'));
  const pending = defer<Response>();
  const requests: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    requests.push(url);
    if (url.pathname === '/replace/game0001') return pending.promise;
    if (url.pathname === '/replace/game0002') throw new Error('offline');
    return Response.json({ id: 'game0005', html: card('game0005') });
  });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  await import('../src/bits.tvGames');
  for (const id of ['game0001', 'game0002', 'archived', 'game0003']) pubsub.emit('socket.in.finish', { id });

  // A finished card can still be rematched during the first seven seconds.
  t.mock.timers.tick(6999);
  assert.equal(requests.length, 0);
  t.mock.timers.tick(1);
  await nextTurn();
  assert.deepEqual(
    requests.map(r => r.pathname),
    ['/replace/game0001'],
  );
  assert.deepEqual(requests[0].searchParams.getAll('exclude'), ['game0001', 'game0002', 'game0003']);
  pending.resolve(Response.json({ id: 'game0004', html: card('game0004') }));
  await nextTurn();
  // Each queued request gets a fresh animation frame after the preceding one settles.
  for (const id of ['game0002', 'game0003']) {
    t.mock.timers.tick(0);
    await nextTurn();
    assert.equal(requests.at(-1)?.pathname, '/replace/' + id);
  }

  assert.deepEqual(
    requests.map(r => r.pathname),
    ['/replace/game0001', '/replace/game0002', '/replace/game0003'],
  );
  assert.deepEqual(requests[1].searchParams.getAll('exclude'), ['game0004', 'game0002', 'game0003']);
  assert.deepEqual(displayed(), ['/game0004/black', '/game0002/black', '/game0005/black']);
  assert.equal(document.querySelector('.tv-recent a')?.getAttribute('href'), '/archived/black');
});
