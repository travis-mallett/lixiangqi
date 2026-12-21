import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { pubsub } from '../src/pubsub';

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];
  readonly sent: string[] = [];
  readyState = FakeWebSocket.CONNECTING;
  onopen = () => {};
  onclose = (_event: CloseEvent) => {};
  onerror = (_event: Event) => {};
  onmessage = (_event: MessageEvent) => {};
  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }
  send(message: string) {
    if (this.readyState === FakeWebSocket.OPEN) this.sent.push(message);
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen();
  }
}

Object.assign(globalThis, { WebSocket: FakeWebSocket });
document.body.dataset.socketDomains = 'localhost';
const cash = await import('../../../public/javascripts/vendor/cash.min.js');
Object.assign(globalThis, { location: window.location, $: cash.default });
const diagnostics: string[] = [];
mock.module(new URL('../src/permalog.ts', import.meta.url).href, {
  namedExports: { log: (message: string) => diagnostics.push(message) },
});
const { wsAcceptSnapshot, wsCancelPendingMove, wsConnect, wsDestroy, wsHasPendingMove, wsSetActivity } =
  await import('../src/socket');

afterEach(() => {
  wsDestroy();
  diagnostics.length = 0;
  FakeWebSocket.instances.length = 0;
  localStorage.clear();
  mock.timers.reset();
});

beforeEach(() => mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }));

test('presence activity is sent on open, update, and clear', () => {
  wsSetActivity('puzzle');
  wsConnect('/socket/v5', false);
  const socket = FakeWebSocket.instances[0];
  assert.match(socket.url, /activity=puzzle/);
  socket.open();
  assert.deepEqual(JSON.parse(socket.sent.at(-1)), { t: 'presence', d: { activity: 'puzzle', group: null } });

  wsSetActivity('lobby');
  assert.deepEqual(JSON.parse(socket.sent.at(-1)), { t: 'presence', d: { activity: 'lobby', group: null } });
  wsSetActivity();
  assert.deepEqual(JSON.parse(socket.sent.at(-1)), { t: 'presence', d: { activity: null, group: null } });
});

test('shared visitor id persists and reconnect URL uses latest activity', () => {
  wsSetActivity('pool-id');
  wsConnect('/socket/v5', false);
  const first = FakeWebSocket.instances[0];
  const firstVisitor = new URL(first.url).searchParams.get('visitor');
  assert.ok(firstVisitor);
  wsSetActivity('ai');
  wsDestroy();
  wsConnect('/socket/v5', false);
  const secondVisitor = new URL(FakeWebSocket.instances[1].url).searchParams.get('visitor');
  assert.equal(secondVisitor, firstVisitor);
  assert.match(FakeWebSocket.instances[1].url, /activity=ai/);
});

test('heartbeat expiry signals a disconnect and resumes from the last received version', t => {
  const status = document.body.appendChild(document.createElement('a'));
  status.id = 'network-status';
  t.after(() => status.remove());
  const events: string[] = [];
  const opened = () => events.push('open');
  const closed = () => events.push('close');
  pubsub.on('socket.open', opened);
  pubsub.on('socket.close', closed);
  t.after(() => {
    pubsub.off('socket.open', opened);
    pubsub.off('socket.close', closed);
  });
  const onReconnect = t.mock.fn();
  wsConnect('/play/test/v6', 4, { onReconnect });
  const first = FakeWebSocket.instances[0];
  first.open();
  assert.equal(onReconnect.mock.callCount(), 0);
  first.onmessage({ data: JSON.stringify({ v: 5 }) } as MessageEvent);
  mock.timers.tick(9000);
  assert.equal(status.textContent, String(i18n.site.reconnecting));
  assert.equal(first.readyState, FakeWebSocket.CLOSED);
  const second = FakeWebSocket.instances[1];
  assert.equal(new URL(second.url).searchParams.get('v'), '5');
  second.open();
  assert.equal(status.textContent, String(i18n.site.online));
  second.close();
  second.onclose({ wasClean: false, code: 1006 } as CloseEvent);
  mock.timers.tick(3500);
  FakeWebSocket.instances[2].open();
  assert.deepEqual(events, ['open', 'close', 'open', 'close', 'open']);
  assert.equal(onReconnect.mock.callCount(), 2);
});

test('failed handshakes require one catch-up on the first successful open', t => {
  const onReconnect = t.mock.fn();
  wsConnect('/play/test/v6', 0, { onReconnect });
  mock.timers.tick(9000);
  mock.timers.tick(9000);
  assert.equal(onReconnect.mock.callCount(), 0);
  FakeWebSocket.instances[2].open();
  assert.equal(onReconnect.mock.callCount(), 1);
  assert.equal(diagnostics.length, 2);
  assert.match(diagnostics[0], /^Socket play disconnected \(handshake timeout,/);
  assert.match(diagnostics[1], /^Socket play transport reopened after \d+ms$/);
  assert.ok(diagnostics.every(line => !line.includes('/play/test/v6')));
});

test('a newer snapshot advances the cursor past duplicate events and stale snapshots', () => {
  const received: string[] = [];
  wsConnect('/play/test/v6', 1, { receive: (_, data: string) => received.push(data) });
  const first = FakeWebSocket.instances[0];
  first.open();
  assert.equal(wsAcceptSnapshot(3), true);
  first.onmessage({ data: JSON.stringify({ t: 'move', d: 'duplicate', v: 3 }) } as MessageEvent);
  first.onmessage({ data: JSON.stringify({ t: 'move', d: 'new', v: 4 }) } as MessageEvent);
  assert.equal(wsAcceptSnapshot(3), false);
  assert.deepEqual(received, ['new']);
  mock.timers.tick(9000);
  assert.equal(new URL(FakeWebSocket.instances[1].url).searchParams.get('v'), '4');
});

test('the first item of a batch can wait for a missing version just like a standalone event', () => {
  const received: string[] = [];
  wsConnect('/challenge/test/socket/v5', 1, { receive: t => received.push(t) });
  const socket = FakeWebSocket.instances[0];
  socket.open();
  socket.onmessage({
    data: JSON.stringify({
      t: 'batch',
      d: [
        { t: 'later', v: 3 },
        { t: 'earlier', v: 2 },
      ],
    }),
  } as MessageEvent);
  mock.timers.tick(200);
  assert.deepEqual(received, ['earlier', 'later']);
});

test('fast events cannot postpone a gap and reconnect starts with the last applied cursor', t => {
  const recover = t.mock.fn();
  const received: string[] = [];
  wsConnect('/play/test/v6', 4, { onReconnect: recover, receive: t => received.push(t) });
  const first = FakeWebSocket.instances[0];
  first.open();
  for (let v = 6; v <= 15; v++) {
    first.onmessage({ data: JSON.stringify({ t: 'future', v }) } as MessageEvent);
    mock.timers.tick(200);
  }
  assert.deepEqual(received, []);
  const second = FakeWebSocket.instances[1];
  assert.equal(new URL(second.url).searchParams.get('v'), '4');
  second.open();
  assert.equal(recover.mock.callCount(), 1);
  second.onmessage({ data: JSON.stringify({ t: 'missing', v: 5 }) } as MessageEvent);
  mock.timers.tick(2100);
  assert.deepEqual(received, ['missing']);
  assert.equal(FakeWebSocket.instances.length, 2);
});

test('a snapshot fills a version gap before queued events run and discards duplicates', async () => {
  const received: string[] = [];
  wsConnect('/watch/test/v6', 1, { receive: t => received.push(t) });
  const socket = FakeWebSocket.instances[0];
  socket.open();
  for (const v of [5, 4, 3, 5])
    socket.onmessage({ data: JSON.stringify({ t: String(v), v }) } as MessageEvent);
  assert.equal(wsAcceptSnapshot(3), true);
  received.push('snapshot');
  await Promise.resolve();
  assert.deepEqual(received, ['snapshot', '4', '5']);
  mock.timers.tick(2200);
  assert.equal(FakeWebSocket.instances.length, 1);
});

test('overflow recovers once and drops the remainder of the old transport batch', t => {
  const onReconnect = t.mock.fn();
  wsConnect('/play/test/v6', 1, { onReconnect });
  const first = FakeWebSocket.instances[0];
  first.open();
  const events = Array.from({ length: 300 }, (_, i) => ({ t: 'future', v: i + 3 }));
  first.onmessage({ data: JSON.stringify({ t: 'batch', d: events }) } as MessageEvent);
  FakeWebSocket.instances[1].open();
  mock.timers.tick(2100);
  assert.equal(onReconnect.mock.callCount(), 1);
  assert.equal(FakeWebSocket.instances.length, 2);
});

test('an outstanding gap is cancelled when changing pages', t => {
  const onReconnect = t.mock.fn();
  wsConnect('/watch/test/v6', 1, { onReconnect });
  const socket = FakeWebSocket.instances[0];
  socket.open();
  socket.onmessage({ data: JSON.stringify({ t: 'move', v: 3 }) } as MessageEvent);
  wsConnect('/socket/v5', false);
  mock.timers.tick(2100);
  assert.equal(onReconnect.mock.callCount(), 0);
  assert.equal(FakeWebSocket.instances.length, 2);
});

test('moves queued before opening are registered once and stop retransmitting after acknowledgement', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const connection = wsConnect('/play/test/v6', 0);
  const socket = FakeWebSocket.instances[0];
  connection.send('move', { u: 'a1a2' }, { ackable: true });
  assert.equal(wsHasPendingMove(), true);
  now = 4000;
  mock.timers.tick(4000);
  socket.open();
  const moves = () => socket.sent.filter(s => s.includes('"move"')).map(s => JSON.parse(s));
  assert.equal(moves().length, 1);
  assert.equal(wsHasPendingMove(), true);
  socket.onmessage({ data: JSON.stringify({ t: 'ack', d: moves()[0].d.a }) } as MessageEvent);
  assert.equal(wsHasPendingMove(), false);
  now = 8000;
  mock.timers.tick(4000);
  assert.equal(moves().length, 1);
});

test('a replacement move supersedes only the earlier move after a dropped connection', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const connection = wsConnect('/play/test/v6', 0);
  const first = FakeWebSocket.instances[0];
  first.open();
  connection.send('move', { u: 'a4a5', revision: 0 }, { ackable: true });
  connection.send('berserk', {}, { ackable: true });
  first.close();
  first.onclose({ code: 1006 } as CloseEvent);
  mock.timers.tick(3500);
  const second = FakeWebSocket.instances[1];
  second.open();
  connection.send('move', { u: 'c4c5', revision: 0 }, { ackable: true });
  const replacement = JSON.parse(second.sent.at(-1));
  second.onmessage({ data: JSON.stringify({ t: 'ack', d: replacement.d.a }) } as MessageEvent);
  now = 4000;
  mock.timers.tick(3600);
  assert.equal(
    second.sent.some(s => s.includes('a4a5')),
    false,
  );
  assert.equal(
    second.sent.some(s => s.includes('berserk')),
    true,
  );
  assert.equal(wsHasPendingMove(), false);
});

test('a lost acknowledgement retries the same turn until confirmed, even across reconnect', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const connection = wsConnect('/play/test/v6', 0);
  const first = FakeWebSocket.instances[0];
  first.open();
  connection.send('move', { u: 'i10i9', revision: 7 }, { ackable: true, millis: 0 });
  const original = first.sent.at(-1)!;
  first.close();
  first.onclose({ code: 1006 } as CloseEvent);
  now = 3500;
  mock.timers.tick(3500);
  const second = FakeWebSocket.instances[1];
  second.open();
  assert.equal(second.sent.at(-1), original);
  assert.equal(JSON.parse(original).d.s, '0');
  // The round event can beat (or replace) the gateway ack.
  wsCancelPendingMove();
  now += 3600;
  mock.timers.tick(3600);
  assert.equal(second.sent.filter(s => s === original).length, 1);
  assert.equal(wsHasPendingMove(), false);
});

test('a correction before open cancels an offline move without dropping chat', () => {
  const connection = wsConnect('/play/test/v6', 0);
  connection.send('move', { u: 'a1a1', revision: 4 }, { ackable: true });
  connection.send('talk', 'hello');
  wsCancelPendingMove();
  const socket = FakeWebSocket.instances[0];
  socket.open();
  assert.equal(
    socket.sent.some(s => s.includes('a1a1')),
    false,
  );
  assert.ok(socket.sent.includes(JSON.stringify({ t: 'talk', d: 'hello' })));
});

test('messages submitted after a native close wait for the replacement connection', () => {
  const connection = wsConnect('/socket/v5', false);
  const first = FakeWebSocket.instances[0];
  first.open();
  first.close();
  first.onclose({ code: 1006 } as CloseEvent);
  connection.send('talk', 'hello');
  mock.timers.tick(3500);
  const second = FakeWebSocket.instances[1];
  second.open();
  assert.ok(second.sent.includes(JSON.stringify({ t: 'talk', d: 'hello' })));
});

test('returning to a long-idle inbox restores the default connection', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  wsConnect('/socket/v5', false, { options: { pongTimeout: 3 * 60 * 60 * 1000 } });
  const first = FakeWebSocket.instances[0];
  first.open();
  now = 11 * 60 * 1000;
  mock.timers.tick(10_000);
  mock.timers.tick(2 * 60 * 60 * 1000);
  assert.equal(first.readyState, FakeWebSocket.CLOSED);
  document.dispatchEvent(new window.Event('visibilitychange'));
  assert.equal(FakeWebSocket.instances.length, 2);
});
