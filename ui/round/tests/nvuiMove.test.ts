import assert from 'node:assert/strict';
import { test } from 'node:test';

import type RoundController from '../src/ctrl';
import type { SocketMove } from '../src/interfaces';
import { accessibleMoves } from '../src/nvuiMove';

function setup() {
  const data = {
    player: { color: 'white' },
    game: { player: 'black', variant: { key: 'standard' } },
    moveRevision: 10,
    pref: { enablePremove: true },
  };
  const sent: { move: SocketMove; premove: boolean }[] = [];
  const notify = {
    text: '',
    set(message: string) {
      this.text = String(message);
    },
  };
  const ctrl = {
    data,
    board: { allowsMove: (from: string, to: string) => from === 'h3' && to === 'e3' },
    replaying: () => false,
    actualSendMove: (move: SocketMove, { premove }: { premove: boolean }) => {
      sent.push({ move, premove });
      return true;
    },
  };
  const moves = accessibleMoves(ctrl as unknown as RoundController, notify);
  function receive(previous = 10) {
    data.game.player = 'white';
    data.moveRevision = previous + 1;
    moves.playPremove(previous);
  }
  return { moves, receive, sent, data, notify, ctrl };
}

test('blind input handles one opponent reply and clears only the corresponding announcement', () => {
  const { moves, receive, sent, notify } = setup();
  moves.submitMove(' H3E3 ');
  assert.equal(notify.text, i18n.nvui.premoveRecorded('h3e3'));
  assert.equal(sent.length, 0);
  receive();
  assert.equal(notify.text, '');
  receive();
  assert.equal(notify.text, '');
  assert.deepEqual(sent, [{ move: { u: 'h3e3', revision: 11 }, premove: true }]);
});

test('an obsolete or cancelled premove never plays even when the move is legal', () => {
  for (const reason of ['new turn', 'cancel', 'takeback', 'disabled']) {
    const { moves, receive, sent, data, notify } = setup();
    moves.submitMove('h3e3');
    if (reason === 'cancel') moves.submitMove('');
    if (reason === 'takeback') moves.cancelPremove();
    if (reason === 'disabled') data.pref.enablePremove = false;
    receive(reason === 'new turn' ? 12 : 10);
    assert.equal(notify.text, String(i18n.nvui.premoveCancelled));
    assert.equal(sent.length, 0);
  }
});

test('an invalid replacement withdraws the old blind premove and preserves the error', () => {
  const { moves, receive, sent, notify } = setup();
  moves.submitMove('h3e3');
  moves.submitMove('h3e');
  assert.equal(notify.text, i18n.nvui.invalidMove + ': h3e');
  receive();
  assert.equal(sent.length, 0);
  assert.equal(notify.text, i18n.nvui.invalidMove + ': h3e');
});

test('blind premoves respect the same restrictions as the board', () => {
  for (const reason of ['disabled', 'banqi', 'replay']) {
    const { moves, receive, sent, data, notify, ctrl } = setup();
    if (reason === 'disabled') data.pref.enablePremove = false;
    if (reason === 'banqi') data.game.variant.key = 'banqi';
    if (reason === 'replay') ctrl.replaying = () => true;
    moves.submitMove('h3e3');
    assert.equal(notify.text, i18n.nvui.invalidMove + ': h3e3');
    receive();
    assert.equal(sent.length, 0);
  }
});

test('a reply without a premove preserves other messages and a new input uses the current position', () => {
  const { moves, receive, sent, notify } = setup();
  notify.set('Opponent offered a draw');
  receive();
  assert.equal(notify.text, 'Opponent offered a draw');
  for (const move of ['h10e10', 'h3e0', 'z3e3']) {
    moves.submitMove(move);
    assert.equal(notify.text, i18n.nvui.invalidMove + ': ' + move);
  }
  moves.submitMove('h3e3');
  assert.equal(notify.text, '');
  assert.deepEqual(sent, [{ move: { u: 'h3e3', revision: 11 }, premove: false }]);
});

test('a correction clears the rejected move only when sent and preserves newer notifications', () => {
  const { moves, receive, notify, ctrl } = setup();
  receive();
  moves.submitMove('h3a3');
  const rejection = notify.text;
  const send = ctrl.actualSendMove;
  ctrl.actualSendMove = () => false;
  moves.submitMove('h3e3');
  assert.equal(notify.text, rejection);
  ctrl.actualSendMove = send;
  notify.set('Opponent offered a draw');
  moves.submitMove('h3e3');
  assert.equal(notify.text, 'Opponent offered a draw');
});

test('a premove that became illegal is announced once and never retried', () => {
  const { moves, receive, sent, notify } = setup();
  moves.submitMove('h3a3');
  receive();
  assert.equal(notify.text, i18n.nvui.invalidMove + ': h3a3');
  notify.set('New message');
  receive(12);
  assert.equal(notify.text, 'New message');
  assert.equal(sent.length, 0);
});
