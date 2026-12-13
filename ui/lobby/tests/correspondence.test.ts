import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, classModule, h, init } from 'snabbdom';

import type LobbyController from '../src/ctrl';
import type { NowPlaying } from '../src/interfaces';
import correspondence from '../src/view/correspondence';
import { render as realTime } from '../src/view/realTime/list';

document.documentElement.lang = 'en';
const { default: correspondenceDeck } = await import('../src/view/correspondenceDeck');

const offerVariants = {
  xiangqi: { name: 'Xiangqi', icon: '帥' },
  minixiangqi: { name: 'Mini Xiangqi', icon: '迷' },
};

test('the correspondence deck counts every active card and excludes pending offers', () => {
  const ctrl = {
    data: {
      nowPlaying: Array.from({ length: 20 }, (_, index) => ({
        gameId: `game${index}`,
        fullId: `game${index}seat`,
        speed: index < 18 ? 'correspondence' : index === 18 ? 'unlimited' : 'blitz',
        fen: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w',
        color: 'white',
        lastMove: '',
        variant: { key: 'xiangqi' },
        opponent: { username: 'Opponent' },
      })),
      kingdomsPlaying: [
        { gameId: 'kingdom', realTime: false, players: ['Me', 'Two', 'Three'], position: '' },
      ],
    },
    kingdomOffers: [{ id: 'pending1', timeMode: 'correspondence', users: ['me'] }],
    myKingdomOffer: () => true,
    opts: { waitingToStart: 'Waiting to start' },
  } as unknown as LobbyController;
  const element = init([attributesModule])(document.createElement('section'), correspondenceDeck(ctrl)!)
    .elm as HTMLElement;
  assert.equal(element.querySelector('.lobby__correspondence-header span')?.textContent, '20');
  assert.equal(element.querySelectorAll('.lobby__correspondence-card').length, 21);
  assert(element.querySelector('a[href="/game18seat"]'));
  assert(element.querySelector('a[href="/three-kingdoms/game/kingdom"]'));
  assert(!element.querySelector('a[href="/game19seat"]'));
});

test('a Janggi correspondence card follows formation selection through the first move', () => {
  const game: NowPlaying = {
    gameId: 'janggi01',
    fullId: 'janggi01cho1',
    color: 'white',
    fen: 'rnba1abnr/4k4/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/4K4/RNBA1ABNR w janggi - 0 1',
    lastMove: '',
    variant: { key: 'janggi', name: 'Janggi' },
    speed: 'correspondence',
    perf: 'janggi',
    ranked: false,
    hasMoved: false,
    opponent: { id: 'han', username: 'Han' },
    isMyTurn: false,
    secondsLeft: 86400,
    janggiSetup: 'black',
  };
  const ctrl = { data: { nowPlaying: [game] } } as unknown as LobbyController;
  const patch = init([attributesModule, classModule]);
  let deck = patch(document.createElement('section'), correspondenceDeck(ctrl)!);
  const card = () => (deck.elm as HTMLElement).querySelector('a')!;
  const check = (status: string, actionable: boolean) => {
    assert.equal(card().getAttribute('aria-label'), `Han. ${status}`);
    assert.equal(card().classList.contains('lobby__correspondence-card--my-turn'), actionable);
    assert.equal(!!card().querySelector('time'), actionable);
  };
  check(i18n.site.janggiWaiting, false);
  game.janggiSetup = 'white';
  game.isMyTurn = true;
  game.fen = game.fen.replace('rnba1abnr', 'rbna1abnr');
  deck = patch(deck, correspondenceDeck(ctrl)!);
  check(i18n.site.janggiFormation, true);
  assert(card().querySelector('.mini-board')?.getAttribute('data-state')?.startsWith(game.fen));
  delete game.janggiSetup;
  deck = patch(deck, correspondenceDeck(ctrl)!);
  check(i18n.site.yourTurn, true);
  game.isMyTurn = false;
  deck = patch(deck, correspondenceDeck(ctrl)!);
  check(i18n.site.waitingForOpponent, false);
});

test('a full correspondence lobby routes offer clicks by ID', () => {
  const actions: unknown[] = [];
  const ctrl = {
    opts: { offerVariants },
    me: { username: 'player' },
    data: {
      seeks: Array.from({ length: 8 }, (_, i) => ({
        id: String(i),
        username: i ? 'opponent' : 'player',
        rank: '1D',
        days: 2,
        variant: i ? { key: 'minixiangqi' } : undefined,
        action: i ? 'joinSeek' : 'cancelSeek',
      })),
    },
    openSetupFromLobby: (...args: unknown[]) => actions.push(args),
    clickSeek: (id: string) => actions.push(id),
  } as unknown as LobbyController;
  const node = init([attributesModule])(document.createElement('section'), h('div', correspondence(ctrl)));
  const lobby = node.elm as HTMLElement;
  assert.equal(lobby.querySelector('th:last-child')?.textContent, String(i18n.site.variant));
  assert.equal(lobby.querySelector('tr.cancel td:last-child')?.textContent, 'Xiangqi');
  assert.equal(lobby.querySelector('tr.join td:last-child')?.textContent, 'Mini Xiangqi');
  lobby.querySelector<HTMLElement>('tr.join [data-icon="迷"]')!.click();
  lobby.querySelector<HTMLElement>('tr.cancel td')!.click();
  assert.deepEqual(actions, ['1', '0']);
});

test('a reserved seat moves to the participant deck and other players can still join', () => {
  const joined: string[] = [];
  const ctrl = {
    data: { seeks: [], nowPlaying: [] },
    opts: { waitingToStart: 'Waiting to start' },
    me: { username: 'Han' },
    kingdomOffers: [
      { id: 'pending1', creator: 'alice', users: ['alice', 'han'], days: 2 },
      { id: 'mixedbot', creator: 'mei', users: ['mei'], botLevel: 4, days: 3 },
    ],
    myKingdomOffer(o: { users: string[] }) {
      return o.users.includes(this.me.username.toLowerCase());
    },
    clickKingdomOffer(id: string) {
      joined.push(id);
    },
  };
  const lobby = ctrl as unknown as LobbyController;
  const mount = () =>
    init([attributesModule, classModule])(
      document.createElement('section'),
      h('div', [correspondence(lobby), ...(correspondenceDeck(lobby) ? [correspondenceDeck(lobby)!] : [])]),
    ).elm as HTMLElement;
  const member = mount();
  assert(member.querySelector('a[href="/#home-tab-seeks"]'));
  assert(member.querySelector('.lobby__correspondence-card--pending [data-three-kingdoms-position]'));
  assert.equal(member.querySelector('.lobby__correspondence-status')?.textContent, 'Waiting to start · 2/3');
  assert.equal(member.querySelectorAll('tr.seek').length, 2);
  assert(member.querySelector('tr.reserved[data-kingdom="pending1"]'));
  ctrl.me.username = 'Alice';
  assert(mount().querySelector('tr.cancel[data-kingdom="pending1"]'));
  assert(
    member.querySelector('[data-kingdom="mixedbot"]')?.textContent?.includes(`${i18n.threeKingdoms.level} 4`),
  );
  ctrl.me.username = 'third';
  const viewer = mount();
  assert.equal(viewer.querySelectorAll('tr.seek').length, 2);
  viewer.querySelector<HTMLElement>('[data-kingdom="pending1"] td')!.click();
  assert.deepEqual(joined, ['pending1']);
});

test('real-time offers show variant names and icons for ordinary and custom positions', () => {
  const ctrl = { opts: { offerVariants }, redraw() {} } as unknown as LobbyController;
  const hooks = (['standard', 'minixiangqi', 'fromPosition'] as const).map((variant, i) => ({
    id: String(i),
    sri: 'opponent',
    action: 'join' as const,
    clock: '5+0',
    t: 300,
    i: 0,
    perf: 'xiangqi',
    variant,
  }));
  const node = init([attributesModule])(document.createElement('section'), h('div', realTime(ctrl, hooks)));
  const lobby = node.elm as HTMLElement;
  assert.equal(lobby.querySelector('th:last-child')?.textContent, String(i18n.site.variant));
  for (const [id, name, icon] of [
    ['0', 'Xiangqi', '帥'],
    ['1', 'Mini Xiangqi', '迷'],
    ['2', String(i18n.variant.fromPosition), '帥'],
  ]) {
    const cell = lobby.querySelector(`tr[data-id="${id}"] td:last-child`)!;
    assert.equal(cell.textContent, name);
    assert.equal(cell.querySelector('[data-icon]')?.getAttribute('data-icon'), icon);
  }
});

test('live two-player and three-player offers share one header and preserve separate click routes', () => {
  const clicks: string[] = [];
  const ctrl = {
    opts: { offerVariants },
    me: { username: 'Han' },
    redraw() {},
    clickHook: (id: string) => clicks.push('hook:' + id),
    clickKingdomOffer: (id: string) => clicks.push('kingdom:' + id),
    myKingdomOffer: () => false,
    kingdomOffers: [
      {
        id: 'kingdom1',
        creator: 'alice',
        users: ['alice'],
        timeMode: 'realTime',
        initialSeconds: 300,
        incrementSeconds: 3,
      },
    ],
  } as unknown as LobbyController;
  const hooks = [
    {
      id: 'hook1',
      sri: 'alice',
      action: 'join' as const,
      clock: '5+0',
      t: 300,
      i: 0,
      perf: 'xiangqi',
      variant: 'standard' as const,
    },
  ];
  const node = init([attributesModule, classModule])(
    document.createElement('section'),
    realTime(ctrl, hooks),
  );
  const root = node.elm as HTMLElement;
  assert.equal(root.querySelectorAll('thead').length, 1);
  const rows = Array.from(root.querySelectorAll('tbody tr'));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].dataset['id'], 'hook1');
  assert(rows[1].classList.contains('hooks__variant-divider'));
  assert.equal(rows[2].dataset['kingdom'], 'kingdom1');
  rows[1].querySelector<HTMLElement>('td')!.click();
  root.querySelector<HTMLElement>('tr[data-id="hook1"] td')!.click();
  root.querySelector<HTMLElement>('tr[data-kingdom="kingdom1"] td')!.click();
  assert.deepEqual(clicks, ['hook:hook1', 'kingdom:kingdom1']);
});

test('correspondence groups Xiangqi above the variant divider and all other variants below it', () => {
  const clicks: string[] = [];
  const ctrl = {
    opts: { offerVariants },
    me: { username: 'Han' },
    clickSeek: (id: string) => clicks.push('seek:' + id),
    clickKingdomOffer: (id: string) => clicks.push('kingdom:' + id),
    myKingdomOffer: () => false,
    data: {
      seeks: [
        {
          id: 'janggi1',
          username: 'Ronin',
          rank: '',
          days: 2,
          variant: { key: 'janggi' },
          action: 'joinSeek',
        },
        {
          id: 'xq1',
          username: 'Alice',
          rank: '1D',
          days: 3,
          variant: { key: 'standard' },
          action: 'joinSeek',
        },
        { id: 'banqi1', username: 'Bob', rank: '', days: 3, variant: { key: 'banqi' }, action: 'joinSeek' },
      ],
    },
    kingdomOffers: [{ id: 'tk1', creator: 'mei', users: ['mei'], days: 3 }],
  } as unknown as LobbyController;
  const root = init([attributesModule, classModule])(document.createElement('section'), correspondence(ctrl))
    .elm as HTMLElement;
  const rows = Array.from(root.querySelectorAll('tbody tr'));
  assert.deepEqual(
    rows.map(r =>
      r.classList.contains('hooks__variant-divider') ? 'divider' : (r.dataset['id'] ?? r.dataset['kingdom']),
    ),
    ['xq1', 'divider', 'janggi1', 'banqi1', 'tk1'],
  );
  rows[1].querySelector<HTMLElement>('td')!.click();
  assert.deepEqual(clicks, []);
});
