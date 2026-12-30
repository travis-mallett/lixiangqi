import assert from 'node:assert/strict';
import { test } from 'node:test';

import { banqiInvitation, sideLabel, sideName } from '../src/setup/color';

test('Banqi setup and invitations distinguish play order from army color', () => {
  assert.equal(String(sideName('banqi', 'white')), 'site.banqiFirstSeat');
  assert.equal(String(sideName('banqi', 'black')), 'site.banqiSecondSeat');
  assert.equal(String(sideLabel('banqi')), 'site.banqiTurnOrder');
  assert.equal(String(sideLabel('xiangqi')), 'site.side');
  assert.equal(String(sideName('banqi', 'random')), 'site.random');
  assert.equal(String(banqiInvitation('white')), 'site.banqiYouPlayFirst');
  assert.equal(String(banqiInvitation('black')), 'site.banqiYouPlaySecond');
  assert.equal(String(banqiInvitation('random')), 'site.banqiRandomSeat');
  assert.equal(String(sideName('xiangqi', 'white')), 'site.white');
  assert.equal(String(sideName('janggi', 'black')), 'site.janggiHan');
});
