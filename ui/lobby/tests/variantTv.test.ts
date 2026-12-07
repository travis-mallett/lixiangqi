import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { renderThreeKingdomsTv, shouldApplyVariantTvFeatured } from '../src/variantTv';

const originalI18n = (globalThis as { i18n?: unknown }).i18n;

afterEach(() => {
  (globalThis as { i18n?: unknown }).i18n = originalI18n;
  document.body.replaceChildren();
});

test('renderThreeKingdomsTv renders and updates a Three Kingdoms TV card and ignores heartbeats', () => {
  (globalThis as { i18n?: unknown }).i18n = {
    site: { anonymous: 'Anonymous', computer: 'Computer' },
    threeKingdoms: { place: (rank: number) => `#${rank}` },
  };
  const container = document.createElement('div');
  container.innerHTML = '<p class="box__pad">No game found</p>';

  assert.equal(renderThreeKingdomsTv(container, {}), false);
  assert.equal(container.querySelector('.three-kingdoms-tv-board'), null);

  const created = renderThreeKingdomsTv(container, {
    id: 'tk123456',
    position: 'pos-v1',
    seats: [
      { color: 'red', user: { name: 'Alice' } },
      { color: 'black', guest: true },
      { color: 'green', aiLevel: 3, place: 2 },
    ],
  });
  assert.equal(created, true);
  assert.equal(container.querySelector('a')?.getAttribute('href'), '/three-kingdoms/game/tk123456');
  assert.equal(
    container.querySelector<HTMLElement>('[data-three-kingdoms-position]')?.dataset.threeKingdomsPosition,
    'pos-v1',
  );
  assert.equal(container.querySelector('.three-kingdoms-tv-board__player--red')?.textContent, 'Alice');
  assert.equal(container.querySelector('.three-kingdoms-tv-board__player--black')?.textContent, 'Anonymous');
  assert.equal(
    container.querySelector('.three-kingdoms-tv-board__player--green')?.textContent,
    'Computer 3 · #2',
  );

  const existingBoard = container.querySelector('[data-three-kingdoms-position]');
  const updated = renderThreeKingdomsTv(container, {
    id: 'tk999999',
    position: 'pos-v2',
    seats: [
      { color: 'red', user: { name: 'Alice' }, place: 1 },
      { color: 'black', guest: true },
      { color: 'green', aiLevel: 3 },
    ],
  });
  assert.equal(updated, true);
  assert.equal(container.querySelector('[data-three-kingdoms-position]'), existingBoard);
  assert.equal(container.querySelector('a')?.getAttribute('href'), '/three-kingdoms/game/tk999999');
  assert.equal(
    container.querySelector<HTMLElement>('[data-three-kingdoms-position]')?.dataset.threeKingdomsPosition,
    'pos-v2',
  );
  assert.equal(container.querySelector('.three-kingdoms-tv-board__player--red')?.textContent, 'Alice · #1');
});

test('shouldApplyVariantTvFeatured rejects short or stale unfinished games and avoids resetting identical finished replays', () => {
  const container = document.createElement('div');
  container.innerHTML =
    '<a class="mini-game mini-game-fin12345 standard is2d" data-replay-initial-fen="start"></a>';

  assert.equal(
    shouldApplyVariantTvFeatured(container, {
      id: 'short123',
      html: '<a class="mini-game"></a>',
      plies: 29,
      live: true,
      finished: false,
      minHomepagePlies: 30,
    }),
    false,
  );
  assert.equal(
    shouldApplyVariantTvFeatured(container, {
      id: 'stale123',
      html: '<a class="mini-game"></a>',
      plies: 40,
      live: false,
      finished: false,
      minHomepagePlies: 30,
    }),
    false,
  );
  assert.equal(
    shouldApplyVariantTvFeatured(container, {
      id: 'fin12345',
      html: '<a class="mini-game mini-game-fin12345"></a>',
      plies: 40,
      live: false,
      finished: true,
      minHomepagePlies: 30,
    }),
    false,
  );
  assert.equal(
    shouldApplyVariantTvFeatured(container, {
      id: 'live1234',
      html: '<a class="mini-game mini-game-live1234"></a>',
      plies: 30,
      live: true,
      finished: false,
      minHomepagePlies: 30,
    }),
    true,
  );
  assert.equal(
    shouldApplyVariantTvFeatured(container, {
      id: 'newfin12',
      html: '<a class="mini-game mini-game-newfin12"></a>',
      plies: 36,
      live: false,
      finished: true,
      minHomepagePlies: 30,
    }),
    true,
  );
});
