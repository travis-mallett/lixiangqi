import assert from 'node:assert/strict';
import { test } from 'node:test';

import { entryAction } from '../src/util';

const me = { id: 'elm', name: 'Elm', rank: 2, absent: false };

test('completed Swiss results have no entry actions for any viewer', () => {
  const finished = { status: 'finished', canJoin: false } as const;
  assert.equal(entryAction(finished), undefined);
  assert.equal(entryAction({ ...finished, joinTeam: 'birch' }, 'bay'), undefined);
  assert.equal(entryAction({ ...finished, me }, me.id), undefined);
  assert.equal(entryAction({ ...finished, me: { ...me, absent: true }, canJoin: true }, me.id), undefined);
});

test('registration, withdrawal and re-entry remain available while eligible', () => {
  const open = { status: 'created', canJoin: true } as const;
  assert.equal(entryAction(open), 'signIn');
  assert.equal(entryAction({ ...open, joinTeam: 'birch' }, 'bay'), 'joinTeam');
  assert.equal(entryAction(open, 'bay'), 'join');
  const live = { status: 'started', canJoin: false, me } as const;
  assert.equal(entryAction({ ...live, finishing: true }, me.id), undefined);
  assert.equal(entryAction({ ...live, finishing: true, canJoin: true }), undefined);
  assert.equal(entryAction(live, me.id), 'withdraw');
  const absent = { ...live, me: { ...me, absent: true } };
  assert.equal(entryAction(absent, me.id), undefined);
  assert.equal(entryAction({ ...absent, canJoin: true }, me.id), 'join');
});
