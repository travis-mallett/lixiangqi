import assert from 'node:assert/strict';
import { test } from 'node:test';
import { init, attributesModule, propsModule, eventListenersModule, type VNode } from 'snabbdom';

import { MANCHU_START_FEN } from 'lib/game/manchu';
import { MINI_XIANGQI_START_FEN } from 'lib/game/minixiangqi';
import { hl } from 'lib/view';

import SetupController from '../src/setupCtrl';
import { rulesetPicker } from '../src/view/setup/components/rulesetPicker';
import { variantPicker } from '../src/view/setup/components/variantPicker';
import { setupModalTitle, setupViews } from '../src/view/setup/modal';

function controller() {
  const root = { leavePool() {}, redraw() {}, pools: [] } as any;
  const ctrl = new SetupController(root);
  root.setupCtrl = ctrl;
  ctrl.loadAiStats = async () => {};
  return { ctrl, root };
}

for (const [variant, fen] of [
  ['minixiangqi', MINI_XIANGQI_START_FEN],
  ['manchu', MANCHU_START_FEN],
]) {
  test(`${variant} editor handoff sends the native variant and bounds its computer level`, () => {
    const { ctrl } = controller();
    ctrl.store.ai({ ...ctrl.store.ai(), aiLevel: 720 });
    ctrl.openModal('ai', { variant: 'fromPosition', fen });
    assert.equal(ctrl.usesVariantLevels(), true);
    assert.equal(ctrl.aiLevel(), 10);
    const data = ctrl.propsToFormData('white');
    assert.equal(data.get('variant'), '3');
    assert.equal(data.get('gameVariant'), variant);
    assert.equal(data.get('fen'), fen);
    assert.equal(data.has('ruleset'), false);
  });
}

for (const type of ['ai', 'friend'] as const) {
  test(`${type} handoff uses the linked position without replacing the saved one`, () => {
    const { ctrl } = controller();
    const store = ctrl.store[type];
    const original = store();
    try {
      ctrl.openModal(type, { variant: 'fromPosition' });
      ctrl.fen(MANCHU_START_FEN);
      assert.equal(store().fen, MANCHU_START_FEN);

      ctrl.openModal(type, { variant: 'fromPosition', fen: MINI_XIANGQI_START_FEN.replaceAll(' ', '_') });
      ctrl.color('black');
      assert.equal(ctrl.propsToFormData('white').get('fen'), MINI_XIANGQI_START_FEN);
      assert.equal(store().color, 'black');
      assert.equal(store().fen, MANCHU_START_FEN);
      ctrl.openModal(type, { variant: 'fromPosition' });
      assert.equal(ctrl.fen(), MANCHU_START_FEN);
    } finally {
      store(original);
    }
  });
}

for (const type of ['ai', 'hook', 'friend'] as const) {
  test(`${type} setup ignores a previously saved Jieqi variant`, () => {
    const { ctrl } = controller();
    ctrl.store[type]({ ...ctrl.store[type](), variant: 'jieqi', color: 'black' });
    ctrl.openModal(type);
    assert.equal(ctrl.variant(), 'standard');
    if (type === 'ai') assert.equal(ctrl.color(), 'white');
    ctrl.openModal(type, { variant: 'jieqi' });
    assert.equal(ctrl.variant(), 'jieqi');
    ctrl.variant('standard');
    assert.equal(ctrl.valid(), true);
    ctrl.openModal(type);
    assert.equal(ctrl.variant(), 'standard');
  });
}

test('friend challenges use the server ruleset even after changing the computer ruleset', () => {
  const { ctrl } = controller();
  ctrl.openModal('ai');
  ctrl.ruleset = 'unrestricted-v1';
  assert.equal(ctrl.propsToFormData('white').get('ruleset'), 'unrestricted-v1');

  ctrl.openModal('friend');
  assert.equal(ctrl.propsToFormData('white').has('ruleset'), false);
});

test('Three Kingdoms friend setup requires one username for a bot game and two for a human game', () => {
  const { ctrl, root } = controller();
  root.me = { username: 'Creator' };
  ctrl.openModal('friend', { variant: 'threeKingdoms' }, 'FirstFriend');
  assert.equal(ctrl.valid(), false);
  ctrl.kingdomFriendBot(true);
  assert.equal(ctrl.valid(), true);
  ctrl.friendUser = 'creator';
  assert.equal(ctrl.valid(), false);
  ctrl.friendUser = 'FirstFriend';
  ctrl.friendUserTwo = 'firstfriend';
  assert.equal(ctrl.valid(), true);
  ctrl.kingdomFriendBot(false);
  assert.equal(ctrl.valid(), false);
  ctrl.friendUserTwo = 'OtherFriend';
  assert.equal(ctrl.valid(), true);
});

test('explicit position and color choices survive setup initialization', () => {
  const { ctrl } = controller();
  ctrl.openModal('ai', { variant: 'fromPosition', fen: 'custom', color: 'black' });
  assert.equal(ctrl.variant(), 'fromPosition');
  assert.equal(ctrl.fen(), 'custom');
  assert.equal(ctrl.color(), 'black');
});

test('switching from Jieqi loads Xiangqi bot performance and uses a supported difficulty', () => {
  const { ctrl } = controller();
  let requests = 0;
  ctrl.loadAiStats = async () => {
    requests++;
    ctrl.aiStats = { levels: [] };
  };
  ctrl.openModal('ai', { variant: 'jieqi' });
  ctrl.aiLevel(10);
  assert.equal(requests, 0);
  ctrl.variant('standard');
  assert.equal(requests, 1);
  assert.equal(ctrl.aiLevel(), 9);
  ctrl.variant('jieqi');
  ctrl.variant('standard');
  assert.equal(requests, 1);
});

test('repetition rule selection stays mounted and usable across redraws', () => {
  const { ctrl, root } = controller();
  ctrl.openModal('ai');
  const patch = init([attributesModule, propsModule, eventListenersModule]);
  const mount = document.createElement('div');
  document.body.append(mount);
  let tree: VNode = patch(mount, rulesetPicker(root));
  root.redraw = () => {
    tree = patch(tree, rulesetPicker(root));
  };
  const select = (tree.elm as HTMLElement).querySelector('select')!;
  for (const value of ['unrestricted-v1', 'tiantian-v1', 'unrestricted-v1']) {
    select.value = value;
    select.dispatchEvent(new window.Event('change'));
    assert.equal(ctrl.ruleset, value);
    assert.equal((tree.elm as HTMLElement).querySelector('select'), select);
    assert.equal(select.value, value);
    assert.equal(select.hidden, false);
  }
  (tree.elm as HTMLElement).remove();
});

test('position setup displays its selected variant instead of silently showing Xiangqi', () => {
  const { ctrl } = controller();
  ctrl.openModal('friend', { variant: 'fromPosition', fen: 'custom' });
  const patch = init([attributesModule, propsModule, eventListenersModule]);
  const mount = document.createElement('div');
  document.body.append(mount);
  const tree = patch(mount, variantPicker(ctrl));
  assert.equal(
    (tree.elm as HTMLElement).querySelector('[data-variant="fromPosition"]')!.getAttribute('aria-selected'),
    'true',
  );
  (tree.elm as HTMLElement).remove();
});

test('correspondence and custom lobby setup dialogs lock time mode, title, and omit rated text', () => {
  const { ctrl, root } = controller();
  root.me = { username: 'Creator' };
  const patch = init([attributesModule, propsModule, eventListenersModule]);

  ctrl.openModal('hook', { timeMode: 'correspondence' });
  assert.deepEqual(ctrl.timeControl.modes, ['correspondence']);
  assert.equal(ctrl.timeControl.canSelectMode(), false);
  const corrHookEl = patch(document.createElement('div'), hl('div', setupViews.hook(root)))
    .elm as HTMLElement;
  assert.equal(corrHookEl.querySelectorAll('[role="tab"]').length, 0);
  assert.notEqual(corrHookEl.querySelector('input[type="range"][min="1"][max="7"]'), null);
  assert.equal(corrHookEl.querySelector('p'), null);
  assert.equal(String(setupModalTitle(ctrl)), String(i18n.site.createCorrespondenceGame));

  ctrl.openModal('hook', { timeMode: 'realTime' });
  assert.deepEqual(ctrl.timeControl.modes, ['realTime']);
  assert.equal(ctrl.timeControl.canSelectMode(), false);
  const customHookEl = patch(document.createElement('div'), hl('div', setupViews.hook(root)))
    .elm as HTMLElement;
  assert.equal(customHookEl.querySelectorAll('[role="tab"]').length, 0);
  assert.notEqual(customHookEl.querySelector('input[type="range"][min="0"][max="38"]'), null);
  assert.equal(customHookEl.querySelector('input[type="range"][min="1"][max="7"]'), null);
  assert.equal(String(setupModalTitle(ctrl)), String(i18n.site.createCustomGame));
});

test('clock sliders have matching labels and announce clock values instead of indices', () => {
  const { ctrl, root } = controller();
  root.me = { username: 'Creator' };
  const patch = init([attributesModule, propsModule, eventListenersModule]);
  const check = (expected: string[]) => {
    const view = patch(document.createElement('div'), hl('div', setupViews.hook(root))).elm as HTMLElement;
    const sliders = [...view.querySelectorAll<HTMLInputElement>('.slider-container input[type="range"]')];
    assert.deepEqual(
      sliders.map(s => s.getAttribute('aria-valuetext')),
      expected,
    );
    assert.equal(new Set(sliders.map(s => s.id)).size, expected.length);
    for (const slider of sliders) {
      assert.ok(slider.id);
      assert.equal(slider.closest('.slider-container')?.querySelector('label')?.htmlFor, slider.id);
    }
  };

  ctrl.openModal('hook', { timeMode: 'realTime' });
  ctrl.timeControl.timeV(2);
  ctrl.timeControl.incrementV(21);
  check(['0.5', '25']);
  ctrl.openModal('hook', { timeMode: 'correspondence' });
  ctrl.timeControl.daysV(7);
  check(['14']);
});
