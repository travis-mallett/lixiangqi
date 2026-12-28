import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, classModule, eventListenersModule, h, init } from 'snabbdom';

import { hl } from 'lib/view';

import type { ChapterPreview } from '../src/study/interfaces';
import type RelayCtrl from '../src/study/relay/relayCtrl';
import RelayPlayerPin from '../src/study/relay/relayPlayerPin';
import type RelayPlayers from '../src/study/relay/relayPlayers';
import type StudyCtrl from '../src/study/studyCtrl';
import { stubTranslations } from './fixtures';

test('broadcast pin button and both game views expose the same pinned player on redraw', async t => {
  const original = {
    lang: document.documentElement.lang,
    matchMedia: window.matchMedia,
    CustomEvent,
    flairSrc: site.asset.flairSrc,
  };
  t.after(() => {
    document.documentElement.lang = original.lang;
    window.matchMedia = original.matchMedia;
    globalThis.CustomEvent = original.CustomEvent;
    site.asset.flairSrc = original.flairSrc;
  });
  document.documentElement.lang = 'fr';
  window.matchMedia = globalThis.matchMedia;
  globalThis.CustomEvent = window.CustomEvent;
  site.asset.flairSrc = flair => `/flair/${flair}`;
  const { renderPlayers } = await import('../src/study/relay/relayPlayers');
  const { gamesLists } = await import('../src/study/relay/relayGames');
  const { previewContent } = await import('../src/study/multiBoard');
  stubTranslations(t, {
    broadcast: { broadcastPinPlayer: 'Épingler', pinned: 'Épinglé' },
    site: { player: 'Joueur', games: 'Parties' },
  });

  const pins = new RelayPlayerPin('testTour', () => {});
  const players = { pins } as RelayPlayers;
  const relay = {
    players,
    roundPath: () => '/broadcast/testTour',
    tourShow: () => true,
  } as unknown as RelayCtrl;
  const red = { name: 'Ann' };
  const chapter: ChapterPreview = {
    id: 'testGame',
    name: 'Game',
    players: { red, black: { name: 'Bob' } },
    orientation: 'red',
    playing: false,
    fen: '',
    position: { initialFen: '', moves: [], ruleset: 'xiangqi' },
  };
  const study = {
    chapters: { list: { all: () => [chapter] } },
    data: { chapter },
    multiBoard: { showResults: () => false },
    relay,
  } as unknown as StudyCtrl;
  const patch = init([attributesModule, classModule, eventListenersModule]);
  const renderTable = () => hl('div', renderPlayers(players, [red]));
  let table = patch(document.createElement('section'), renderTable());
  const button = (table.elm as HTMLElement).querySelector<HTMLButtonElement>('td.pin button')!;
  for (const pinned of [false, true, false]) {
    if (pins.isPlayerPinned(red) !== pinned) button.click();
    table = patch(table, renderTable());
    assert.equal(pins.isPlayerPinned(red), pinned);
    assert.equal(button.title, 'Épingler');
    assert.equal(button.getAttribute('aria-pressed'), String(pinned));
    assert.equal(button.querySelector('img')!.alt, '');

    const [top, , bottom] = previewContent(chapter, 'red', undefined, false, undefined, pins);
    for (const view of [gamesLists(study, relay), h('div', [top, bottom])]) {
      const root = patch(document.createElement('section'), view).elm as HTMLElement;
      const markers = root.querySelectorAll<HTMLImageElement>('img.pinned-icon');
      assert.equal(markers.length, pinned ? 1 : 0);
      if (pinned) {
        assert.equal(markers[0].alt, 'Épinglé');
        assert.equal(markers[0].parentElement?.textContent, red.name);
      }
    }
  }
});
