import type { BoardInteraction, BoardPosition } from '@lixiangqi/board';
import assert from 'node:assert/strict';
import { mock, test, type TestContext } from 'node:test';
import { setImmediate as flush } from 'node:timers/promises';
import { Engine, type Rules } from 'threeKingdoms';

import { pubsub } from 'lib/pubsub';

let interaction: BoardInteraction;
let displayed: BoardPosition;
let destroyed = 0;
let zenToggles = 0;
let presence: string | undefined;
let presenceGroup: string | undefined;
mock.module('lib/view/zen', { namedExports: { toggleZenMode: () => zenToggles++ } });
mock.module('lib/board', {
  namedExports: {
    ...(await import('lib/board')),
    createXiangqiBoard: (_element: HTMLElement, position: BoardPosition) => {
      displayed = position;
      return {
        setInteraction(value: BoardInteraction) {
          interaction = value;
        },
        display(value: BoardPosition) {
          displayed = value;
        },
        setPresentation() {},
        destroy() {
          destroyed++;
        },
      };
    },
    makeBoardResizable() {},
  },
});
mock.module('lib/socket', {
  namedExports: {
    ...(await import('lib/socket')),
    wsSetActivity: (activity?: string, group?: string) => {
      presence = activity;
      presenceGroup = group;
    },
  },
});
mock.module('lib/menuHover', { defaultExport() {} });

document.documentElement.lang = 'en';
const { Round, localGame } = await import('../src/variants/threeKingdomsCtrl');
const rules: Rules = (
  await import(new URL('../../../public/three-kingdoms-engine/main.js', import.meta.url).href)
).ThreeKingdoms;

const keyboards = new Map<string, () => void>();
window.matchMedia = globalThis.matchMedia;
Object.assign(site, {
  sound: { preloadBoardSounds() {} },
  mousetrap: {
    bind(keys: string | string[], callback: () => void) {
      for (const key of typeof keys === 'string' ? [keys] : keys) keyboards.set(key, callback);
      return this;
    },
    unbind(key: string) {
      keyboards.delete(key);
      return this;
    },
  },
});
const translations = (namespace: string) =>
  new Proxy(
    {},
    {
      get: (_, key: string) =>
        ['turn', 'controls', 'place', 'drawOffered', 'takebackOffered', 'nbDays', 'nbHours'].includes(key)
          ? (text: string) => `${key}: ${text}`
          : `${namespace}.${key}`,
    },
  );
Object.defineProperty(globalThis, 'i18n', {
  value: { site: translations('site'), threeKingdoms: translations('threeKingdoms') },
});

test('local three-seat play uses round controls, preserves replay, and releases the room', async t => {
  t.mock.method(performance, 'now', () => 0);
  t.mock.method(Date, 'now', () => 1_000_000);
  document.body.innerHTML =
    '<main class="round"><aside class="round__side"></aside><div class="round__app"></div></main>';
  const game = localGame(rules, 'red', 1, 900, 60);
  // Keep opponents idle to test the human move and replay without a worker.
  game.seats.forEach(seat => {
    seat.aiLevel = null;
  });
  const round = new Round(
    document.querySelector('.round__app')!,
    game,
    rules,
    { mode: 'local', me: null, preferences: {} },
    true,
  );
  try {
    assert.equal(presence, 'threeKingdoms-ai');
    assert.equal(presenceGroup, game.id);
    assert.ok(document.querySelector('.round__app.variant-threeKingdoms .rcontrols .ricons'));
    assert.equal(document.querySelectorAll('[data-seat]').length, 3);
    assert.equal(document.querySelectorAll('bo3 button[data-ply]').length, 4);
    assert.equal(document.querySelectorAll('#three-kingdoms').length, 0);
    assert.equal(interaction.mode, 'play');
    assert.equal(document.querySelector('[data-clock="red"]')?.textContent, '15:00');
    keyboards.get('z')!();
    assert.equal(zenToggles, 1);
    const move = rules.inspect(game.position).moves[0];
    const [from, to] = move.split('>');
    if (interaction.mode === 'play') interaction.onMove({ from, to });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(JSON.parse(localStorage.getItem('threeKingdoms.localGame')!).eventCount, 1);
    assert.equal(document.querySelectorAll('.round__event-moves .kingdom-move-row').length, 1);
    assert.equal(document.querySelectorAll('.round__event-moves .kingdom-piece').length, 1);
    assert.equal(displayed.active, 'green');
    const first = document.querySelector<HTMLButtonElement>('bo3 button[data-ply="0"]')!;
    assert.equal(first.disabled, false);
    first.click();
    assert.equal(displayed.active, 'red');
    assert.equal(interaction.mode, 'display');
    keyboards.get('end')!();
    assert.equal(displayed.active, 'green');
    const rotate = document.querySelector<HTMLButtonElement>('button[title="threeKingdoms.rotate"]')!;
    rotate.click();
    assert.equal(document.querySelector('.ruser-bottom [data-seat]')?.getAttribute('data-seat'), 'black');
  } finally {
    round.destroy();
  }
  assert.equal(destroyed, 1);
  assert.equal(presenceGroup, undefined);
  assert.equal(keyboards.size, 0);
  pubsub.emit('zen');
  assert.equal(zenToggles, 1);
  round.destroy();
  assert.equal(destroyed, 1);
});

test('a device clock change cannot flag a Three Kingdoms player or refund elapsed time', t => {
  let elapsed = 300;
  let wall = 1_000_000;
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.method(performance, 'now', () => elapsed);
  t.mock.method(Date, 'now', () => wall);
  document.body.innerHTML = '<main class="round"><div class="round__app"></div></main>';
  const game = localGame(rules, 'red', 1, 900, 60);
  const round = new Round(
    document.querySelector('.round__app')!,
    game,
    rules,
    { mode: 'local', me: null, preferences: {} },
    true,
  );
  const clock = () => document.querySelector('[data-clock="red"]')?.textContent;
  try {
    wall += 3_600_000;
    elapsed += 1250;
    t.mock.timers.tick(200);
    assert.equal(clock(), '14:59');
    wall -= 7_200_000;
    elapsed += 800;
    t.mock.timers.tick(200);
    assert.equal(clock(), '14:58');
  } finally {
    round.destroy();
  }
});

test('server updates preserve a replay cursor and elimination switches the player to spectating', async () => {
  document.body.innerHTML =
    '<main class="round"><aside class="round__side"></aside><div class="round__app"></div></main>';
  let stream: { onmessage: (event: { data: string }) => void; close(): void };
  let closed = false;
  let streamUrl: string | undefined;
  Object.defineProperty(globalThis, 'EventSource', {
    configurable: true,
    value: class {
      onmessage: (event: { data: string }) => void;
      constructor(url: string) {
        streamUrl = url;
        stream = this;
      }
      close() {
        closed = true;
      }
    },
  });
  const originalFetch = globalThis.fetch;
  let invitation: unknown;
  globalThis.fetch = async (url, init) => {
    if (url === '/api/three-kingdoms/challenge' && init?.method === 'POST') {
      invitation = JSON.parse(String(init.body));
      return Response.json({ id: 'rematch1' });
    }
    return Response.json({ lines: [], writeable: false, bookmarked: false });
  };
  let game = localGame(rules, 'red', 1, 900, 60);
  game.seats.forEach(seat => {
    seat.aiLevel = null;
    seat.user = { id: seat.color, name: seat.color };
  });
  game = { ...game, id: 'abcdefgh', source: 'friend' };
  game.clock = {
    ...game.clock,
    timeMode: 'correspondence',
    initialSeconds: 0,
    moveSeconds: 0,
    days: 2,
    deadline: Date.now() + 2 * 86400000,
  };
  const round = new Round(document.querySelector('.round__app')!, game, rules, {
    mode: 'game',
    me: 'red',
    preferences: {},
  });
  const send = (action: string) => {
    const actor = rules.inspect(game.position).turn;
    game = {
      ...game,
      position: rules.event(game.position, actor, action),
      revision: game.revision + 1,
      eventCount: game.eventCount + 1,
      events: [...game.events, { action, actor, at: Date.now(), clocks: game.clock.remaining }],
    };
    stream.onmessage({ data: JSON.stringify(game) });
  };
  try {
    assert.equal(presence, 'threeKingdoms-friend');
    assert.equal(streamUrl, '/api/three-kingdoms/game/abcdefgh/stream?player=1');
    send(rules.inspect(game.position).moves[0]);
    keyboards.get('home')!();
    send(rules.inspect(game.position).moves[0]);
    assert.equal(displayed.active, 'red');
    assert.equal(document.querySelectorAll('.round__event-moves .kingdom-piece').length, 2);
    keyboards.get('end')!();
    assert.equal(displayed.active, 'black');
    send(rules.inspect(game.position).moves[0]);
    send('resign');
    assert.equal(interaction.mode, 'display');
    assert.ok(document.querySelector('[data-seat="red"].eliminated'));
    assert.equal(presence, undefined);
    assert.ok(document.querySelector('a[href="/analysis/threeKingdoms?game=abcdefgh"]'));
    assert.equal(closed, false, 'Eliminated players can keep watching the final duel');
    send('resign');
    const rematch = [...document.querySelectorAll('button')].find(
      b => b.textContent === 'threeKingdoms.rematch',
    );
    assert.ok(rematch);
    rematch.click();
    assert.deepEqual(invitation, {
      timeMode: 'correspondence',
      initialSeconds: 0,
      moveSeconds: 0,
      days: 2,
      opponents: game.seats.filter(s => s.color !== 'red').map(s => s.color),
    });
    round.destroy();
    for (const [mode, viewer] of [
      ['tv', null],
      ['game', 'spectator'],
    ] as const) {
      const host = document.createElement('div');
      document.querySelector('main')!.append(host);
      const watcher = new Round(host, game, rules, { mode, me: viewer, preferences: {} });
      try {
        assert.equal(streamUrl, '/api/three-kingdoms/game/abcdefgh/stream');
      } finally {
        watcher.destroy();
      }
    }
  } finally {
    round.destroy();
    globalThis.fetch = originalFetch;
  }
  assert.equal(closed, true);
  assert.equal(document.querySelectorAll('.round__chat').length, 0);
});

for (const searchTime of [0, 750, 2500])
  test(`computer turns take at least two seconds with a ${searchTime}ms search`, async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    t.mock.method(performance, 'now', () => Date.now());
    t.mock.method(Engine.prototype, 'play', async (position: string) => {
      await new Promise(resolve => setTimeout(resolve, searchTime));
      const state = rules.inspect(position);
      return state.moves[0];
    });
    const flush = async () => {
      for (let i = 0; i < 10; i++) await Promise.resolve();
    };
    document.body.innerHTML =
      '<main class="round"><aside class="round__side"></aside><div class="round__app"></div></main>';
    const game = localGame(rules, 'black', 1, 900, 60);
    const round = new Round(
      document.querySelector('.round__app')!,
      game,
      rules,
      { mode: 'local', me: null, preferences: {} },
      true,
    );
    const eventCount = () => JSON.parse(localStorage.getItem('threeKingdoms.localGame')!).eventCount;
    try {
      for (let turn = 0; turn < 2; turn++) {
        t.mock.timers.tick(searchTime);
        await flush();
        if (searchTime < 2000) {
          t.mock.timers.tick(1999 - searchTime);
          await flush();
          assert.equal(eventCount(), turn);
          t.mock.timers.tick(1);
          await flush();
        }
        assert.equal(eventCount(), turn + 1);
      }
    } finally {
      round.destroy();
    }
  });

test('friend rounds show correspondence time and omit the clock for unlimited', t => {
  t.mock.method(performance, 'now', () => 0);
  t.mock.method(Date, 'now', () => 1_000_000);
  for (const timeMode of ['correspondence', 'unlimited'] as const) {
    document.body.innerHTML =
      '<main class="round"><aside class="round__side"></aside><div class="round__app"></div></main>';
    const game = localGame(rules, 'red', 1, 900, 60);
    game.seats.forEach(seat => {
      seat.aiLevel = null;
    });
    game.clock = {
      ...game.clock,
      timeMode,
      initialSeconds: 0,
      moveSeconds: 0,
      days: timeMode === 'correspondence' ? 2 : null,
      deadline: timeMode === 'correspondence' ? Date.now() + 2 * 86400000 : null,
    };
    game.source = 'friend';
    const root = document.querySelector<HTMLElement>('.round__app')!;
    const round = new Round(root, game, rules, { mode: 'local', me: null, preferences: {} }, true);
    try {
      assert.equal(presence, 'threeKingdoms-friend');
      assert.equal(
        document.querySelector('[data-clock="red"]')?.textContent,
        timeMode === 'correspondence' ? 'nbDays: 2' : undefined,
      );
    } finally {
      round.destroy();
    }
  }
});

test('the second human takes over an idle bot and retries a failed submission at the same revision', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
  t.mock.method(performance, 'now', () => Date.now());
  document.body.innerHTML = '<main class="round"><div class="round__app"></div></main>';
  const game = localGame(rules, 'green', 1, 900, 60);
  Object.assign(game, { source: 'friend', id: 'takeover', botHost: 'black', botHostFallbackAt: 15000 });
  for (const seat of game.seats.filter(s => s.color !== 'red')) {
    seat.user = { id: seat.color, name: seat.color };
    seat.aiLevel = null;
  }
  const searches = t.mock.method(Engine.prototype, 'play', async (p: string) => rules.inspect(p).moves[0]);
  mockStream(t);
  let posts = 0;

  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (String(url).endsWith('/bookmark')) return Response.json({ bookmarked: false });
    if (options?.method !== 'POST') return Response.json(game);
    const { action, revision } = JSON.parse(String(options.body));
    assert.equal(revision, 0);
    if (++posts === 1) throw Error('Network interrupted');
    return Response.json({
      ...game,
      revision: 1,
      eventCount: 1,
      position: rules.play(game.position, action),
      events: [{ actor: 'red', action, at: Date.now(), clocks: game.clock.remaining }],
    });
  });
  const round = new Round(document.querySelector('.round__app')!, game, rules, {
    mode: 'game',
    me: 'green',
    preferences: {},
  });
  try {
    t.mock.timers.tick(4999);
    assert.equal(searches.mock.callCount(), 0);
    t.mock.timers.tick(1);
    await flush();
    assert.equal(searches.mock.callCount(), 1);
    t.mock.timers.tick(2000);
    await flush();
    assert.equal(posts, 1);
    t.mock.timers.tick(1000);
    await flush();
    t.mock.timers.tick(2000);
    await flush();
    assert.equal(posts, 2);
    assert.equal(displayed.active, 'green');
    assert.equal(interaction.mode, 'play');
    t.mock.timers.tick(60000);
    assert.equal(searches.mock.callCount(), 2);
  } finally {
    round.destroy();
  }
});

function mockStream(t: TestContext) {
  let stream: { onmessage: (message: { data: string }) => void };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'EventSource');
  Object.defineProperty(globalThis, 'EventSource', {
    configurable: true,
    value: class {
      onmessage: (message: { data: string }) => void;
      constructor() {
        stream = this;
      }
      close() {}
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'EventSource', original);
    else Reflect.deleteProperty(globalThis, 'EventSource');
  });
  return (data: unknown) => stream.onmessage({ data: JSON.stringify(data) });
}

test('a missed takeback and replacement line rebuild replay even after a history read fails', async t => {
  document.body.innerHTML = '<main class="round"><div class="round__app"></div></main>';
  const send = mockStream(t);
  const initial = localGame(rules, 'green', 1, 900, 60);
  const line = (first: number, count: number, revision: number) => {
    let position = initial.position;
    const events = Array.from({ length: count }, (_, i) => {
      const { turn, moves } = rules.inspect(position);
      const action = moves[i ? 0 : first];
      position = rules.play(position, action);
      return { action, actor: turn, at: Date.now(), clocks: initial.clock.remaining };
    });
    return { ...initial, source: 'friend', revision, position, eventCount: count, events };
  };
  const old = line(0, 2, 2);
  const next = line(1, 3, 6);
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++reads === 1) throw Error('temporary failure');
    return Response.json(next);
  });
  const round = new Round(document.querySelector('.round__app')!, old, rules, {
    mode: 'game',
    me: null,
    preferences: {},
  });
  try {
    send({ ...next, events: next.events.slice(-1) });
    await flush();
    assert.equal(reads, 1);
    send({ heartbeat: Date.now() });
    await flush();
    assert.equal(reads, 2);
    keyboards.get('home')!();
    keyboards.get('right')!();
    assert.deepEqual(displayed.lastMove, next.events[0].action.split('>'));
  } finally {
    round.destroy();
  }
});

test('three-seat spectators restore saved games, retry a failed removal and keep bookmarks private from guests', async t => {
  mockStream(t);
  const game = { ...localGame(rules, 'green', 1, 900, 60), id: 'three001', source: 'friend' };
  game.seats.forEach(seat => {
    seat.aiLevel = null;
  });
  let saved = true;
  const writes: boolean[] = [];
  let reads = 0;
  t.mock.method(globalThis, 'fetch', async (path: string, init?: RequestInit) => {
    if (path !== '/api/three-kingdoms/game/three001/bookmark')
      return Response.json({ lines: [], writeable: false });
    if (init?.method === 'POST') {
      writes.push(JSON.parse(String(init.body)).bookmarked);
      if (writes.length === 1) return new Response(null, { status: 503 });
      saved = writes.at(-1)!;
    } else reads++;
    return Response.json({ bookmarked: saved });
  });
  const visit = async (me: string | null, interact: () => Promise<void>) => {
    document.body.innerHTML = '<main class="round"><div class="round__app"></div></main>';
    const round = new Round(document.querySelector('.round__app')!, game, rules, {
      mode: 'game',
      me,
      preferences: {},
    });
    try {
      await flush();
      await interact();
    } finally {
      round.destroy();
    }
  };
  const bookmark = () =>
    [...document.querySelectorAll('button')].find(el => el.textContent === i18n.site.bookmarkThisGame);
  const pressed = () => bookmark()?.getAttribute('aria-pressed');
  await visit('reader', async () => {
    assert.equal(pressed(), 'true');
    bookmark()!.click();
    await flush();
    assert.equal(pressed(), 'true');
    bookmark()!.click();
    await flush();
    assert.equal(pressed(), 'false');
    assert.deepEqual(writes, [false, false]);
  });
  await visit('reader', async () => {
    assert.equal(pressed(), 'false');
    bookmark()!.click();
    await flush();
    assert.equal(pressed(), 'true');
    assert.deepEqual(writes, [false, false, true]);
  });
  await visit(null, async () => {
    assert.equal(bookmark(), undefined);
  });
  assert.equal(reads, 2);
});
