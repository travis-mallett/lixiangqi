import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attributesModule, classModule, init } from 'snabbdom';

import {
  BANQI_PIECE_RANKS,
  isPlayGuideVariant,
  JUNGLE_PIECE_RANKS,
  JUNGLE_THEME_PRESETS,
  PLAY_GUIDE_CONFIGS,
  PlayGuideCtrl,
} from '../src/playGuide';
import { anyClockView, banqiPlayerArmy } from '../src/view/clock';
import {
  mountPlayGuideSideCard,
  renderPlayGuide,
  renderPlayGuideMobileButton,
  renderPlayGuideSideCard,
} from '../src/view/playGuide';

const patch = init([classModule, attributesModule]);

const baseI18n = {
  junglePlayGuide: 'Play Guide & Settings',
  jungleShowPlayGuide: 'Show Play Guide & Settings',
  jungleHidePlayGuide: 'Hide',
  jungleAnimalSounds: 'Animal sounds',
  jungleAnimalCalls: 'Animal calls on selection',
  jungleThemePresets: 'Theme',
  jungleTraditional: 'Traditional',
  jungleHongKong: 'Hong Kong',
  jungleBamboo: 'Bamboo Creek',
  jungleCharacters: 'Chinese characters',
  jungleEmblems: 'Animal emblems',
  junglePortraits: 'Animal portraits',
  junglePieceRanks: 'Piece ranks',
  jungleStrongestToWeakest: 'Stronger animals can capture weaker ones.',
  jungleObjectiveLabel: 'Objective:',
  jungleObjectiveText: 'Get any of your pieces into your opponent’s den.',
  jungleRuleRanksLead: 'Ranks:',
  jungleRuleRanks:
    'Higher-ranked animals capture or block lower ranks (e.g., Wolf eats Cat, not vice versa).',
  jungleRuleTrapsLead: 'Traps:',
  jungleRuleTraps: 'Animals in traps have rank 0 and can be captured by any piece.',
  jungleRuleRatElephantLead: 'Rat vs. Elephant:',
  jungleRuleRatElephant: 'Rat can block or capture Elephant.',
  jungleRuleRatWaterLead: 'Water limit:',
  jungleRuleRatWater: 'Rat cannot capture Elephant when jumping from water to land.',
  jungleRuleRiverJumpLead: 'River jump:',
  jungleRuleRiverJump:
    'Lion and Tiger can jump across a river horizontally or vertically and capture on landing, unless a Rat in the water blocks their path.',
  editorPiece_elephant: 'Elephant',
  editorPiece_lion: 'Lion',
  editorPiece_tiger: 'Tiger',
  editorPiece_leopard: 'Leopard',
  editorPiece_wolf: 'Wolf',
  editorPiece_dog: 'Dog',
  editorPiece_cat: 'Cat',
  editorPiece_rat: 'Rat',
  banqiPlayGuide: 'Play Guide',
  banqiShowPlayGuide: 'Show Play Guide',
  banqiStrongestToWeakest: '7 strongest → 1',
  banqiGuideCannonBadge: 'Jumps',
  banqiGuideSoldierBadge: 'Beats General',
  banqiObjectiveText: 'Capture all of your opponent’s pieces, or leave them with no legal move.',
  banqiRuleSetupLead: 'Setup & turns:',
  banqiRuleSetup:
    'All 32 pieces start face-down. On your turn, flip any hidden piece or move a revealed one; the first flip sets each player’s color.',
  banqiRuleRanksLead: 'Movement & ranks:',
  banqiRuleRanks:
    'Pieces move 1 square orthogonally to an empty square or capture an equal- or lower-ranked revealed enemy piece.',
  banqiRuleSoldierLead: 'Soldier vs. General:',
  banqiRuleSoldier: 'Soldier (1) can capture General (7), and General cannot capture Soldier.',
  banqiRuleCannonLead: 'Cannon jump:',
  banqiRuleCannon:
    'Cannon moves 1 square to an empty square, but captures by jumping over exactly one piece (face-up or face-down) in a straight line onto any revealed enemy piece of any rank.',
  banqiRuleDrawsLead: 'Draws:',
  banqiRuleDraws: '30 consecutive moves without a flip or capture, or threefold repetition, draws the game.',
  banqiGeneral: 'General',
  jieqiAdvisor: 'Advisor',
  jieqiElephant: 'Elephant',
  jieqiChariot: 'Chariot',
  jieqiHorse: 'Horse',
  jieqiCannon: 'Cannon',
  jieqiSoldier: 'Soldier',
  youPlayTheWhitePieces: 'You play the Red pieces',
  youPlayTheBlackPieces: 'You play the black pieces',
  yourTurn: 'Your turn',
  waitingForOpponent: 'Waiting for opponent',
  appearanceSaveFailed: 'Could not save appearance.',
};

(globalThis as any).i18n = { site: baseI18n };
Object.assign(site, {
  asset: { url: (path: string) => '/assets/' + path },
  sound: { preloadJungleSounds() {} },
});

function setupImageAutoLoad(): () => void {
  const proto = window.HTMLImageElement.prototype as any;
  const originalDecode = proto.decode;
  proto.decode = () => Promise.resolve();
  return () => {
    proto.decode = originalDecode;
  };
}

function makeFakeCtrl(
  guide: PlayGuideCtrl | undefined,
  opts: { variant?: string; color?: 'white' | 'black'; statusId?: number } = {},
) {
  return {
    playGuide: guide,
    data: {
      game: {
        variant: { key: opts.variant ?? guide?.variant ?? 'jungle' },
        status: { id: opts.statusId ?? 20 },
      },
      player: {
        color: opts.color ?? 'white',
        spectator: false,
      },
    },
  } as any;
}

test('enables play guide only for registered variants and omits it when absent', () => {
  assert.deepEqual(Object.keys(PLAY_GUIDE_CONFIGS), ['jungle', 'banqi']);
  assert.equal(isPlayGuideVariant('jungle'), true);
  assert.equal(isPlayGuideVariant('banqi'), true);
  assert.equal(isPlayGuideVariant('standard'), false);
  assert.equal(isPlayGuideVariant('jieqi'), false);
  assert.equal(isPlayGuideVariant('manchu'), false);
  assert.equal(isPlayGuideVariant('janggi'), false);

  const ctrl = makeFakeCtrl(undefined, { variant: 'standard' });
  assert.equal(renderPlayGuide(ctrl), undefined);
  assert.equal(renderPlayGuideSideCard(ctrl), undefined);
  assert.equal(renderPlayGuideMobileButton(ctrl), undefined);
});

test('Jungle guide mounts card in left rail between game__meta and mchat, expands settings & themes, and updates piece icons live', async () => {
  const restoreImage = setupImageAutoLoad();
  localStorage.clear();
  delete document.body.dataset.user;
  delete document.body.dataset.variantAppearance;

  const round = document.createElement('main');
  round.className = 'round';
  const side = document.createElement('aside');
  side.className = 'round__side';
  const meta = document.createElement('section');
  meta.className = 'game__meta';
  const chat = document.createElement('section');
  chat.className = 'mchat';
  side.append(meta, chat);
  const panelHost = document.createElement('div');
  round.append(side, panelHost);
  document.body.append(round);

  let panelVnode: any = panelHost;
  let redraws = 0;

  const ctrl = makeFakeCtrl(undefined, { variant: 'jungle', color: 'white' });
  let sideMount: { redraw: () => void; destroy: () => void } = { redraw() {}, destroy() {} };
  const redraw = () => {
    redraws++;
    panelVnode = patch(panelVnode, renderPlayGuide(ctrl)!);
    sideMount.redraw();
  };
  const guide = new PlayGuideCtrl('jungle', redraw);
  ctrl.playGuide = guide;
  sideMount = mountPlayGuideSideCard(ctrl);
  redraw();

  try {
    const sideSlot = () => side.querySelector<HTMLElement>('.play-guide-side-slot')!;
    const sideToggle = () => sideSlot().querySelector<HTMLButtonElement>('.play-guide__toggle');
    const slot = () => document.querySelector<HTMLElement>('.play-guide-slot')!;
    const card = () =>
      document.querySelector<HTMLElement>('section.play-guide.play-guide--jungle#round-play-guide');
    const panelToggle = () => card()?.querySelector<HTMLButtonElement>('.play-guide__toggle');

    // Placed in .round__side directly between .game__meta and .mchat
    assert.equal(meta.nextElementSibling, sideSlot());
    assert.equal(sideSlot().nextElementSibling, chat);
    assert.equal(guide.open, false);
    assert.equal(slot().classList.contains('open'), false);
    assert.equal(card(), null);
    assert.equal(sideToggle()?.getAttribute('aria-expanded'), 'false');
    assert.equal(sideToggle()?.getAttribute('aria-controls'), 'round-play-guide');
    assert.equal(
      sideToggle()?.querySelector('.play-guide__title')?.textContent?.trim(),
      baseI18n.junglePlayGuide,
    );
    assert.ok(sideToggle()?.querySelector('svg.play-guide__chevron'));

    sideToggle()!.click();
    assert.equal(guide.open, true);
    assert.equal(sideSlot().classList.contains('open'), true);
    assert.ok(card()?.classList.contains('open'));
    assert.equal(panelToggle()?.getAttribute('aria-expanded'), 'true');
    assert.equal(
      panelToggle()?.querySelector('.play-guide__title')?.textContent?.trim(),
      baseI18n.junglePlayGuide,
    );
    assert.ok(panelToggle()?.querySelector('svg.play-guide__chevron'));
    assert.ok(document.querySelector('div.play-guide__body#round-play-guide-body'));
    assert.ok(document.querySelector('.play-guide__settings'));
    assert.equal(document.querySelector('.play-guide__close'), null);

    const items = [...document.querySelectorAll<HTMLElement>('.play-guide__piece')];
    assert.equal(items.length, 8);
    assert.deepEqual(
      items.map(el => Number(el.dataset.rank)),
      JUNGLE_PIECE_RANKS.map(p => p.rank),
    );
    assert.equal(
      items[0].querySelector('img')?.getAttribute('src'),
      '/assets/images/jungle/characters/red-elephant.svg',
    );

    // Switch to Hong Kong + Animal Emblems
    await guide.selectPreset(JUNGLE_THEME_PRESETS[1]);
    assert.equal(document.querySelectorAll('.play-guide__preset')[1].getAttribute('aria-pressed'), 'true');
    assert.equal(
      document.querySelector('.play-guide__piece[data-role="elephant"] img')?.getAttribute('src'),
      '/assets/images/jungle/emblems/red-elephant.svg',
    );

    // Switch to Bamboo Creek + Portraits (animal sounds default ON when unset)
    await guide.selectPreset(JUNGLE_THEME_PRESETS[2]);
    assert.equal(
      document.querySelector('.play-guide__piece[data-role="lion"] img')?.getAttribute('src'),
      '/assets/images/jungle/portraits/red-lion.svg',
    );
    assert.equal(document.querySelector<HTMLInputElement>('#cmn-tg-jungle-guide-sounds')!.checked, true);

    await guide.setAnimalSounds(false);
    assert.equal(guide.animalSounds(), false);

    // External board-appearance-loaded event triggers deferred redraw
    const before = redraws;
    document.dispatchEvent(new window.Event('board-appearance-loaded'));
    await Promise.resolve();
    assert.equal(redraws, before + 1);

    // Clicking the disclosure header collapses cleanly back to the left-rail card
    panelToggle()!.click();
    assert.equal(guide.open, false);
    assert.equal(sideSlot().classList.contains('open'), false);
    assert.equal(sideToggle()?.getAttribute('aria-expanded'), 'false');
    assert.equal(document.querySelector('#round-play-guide-body'), null);
  } finally {
    sideMount.destroy();
    guide.destroy();
    round.remove();
    restoreImage();
  }
});

test('Jungle guide uses indigo piece icons when playing Black', () => {
  localStorage.clear();
  delete document.body.dataset.user;
  delete document.body.dataset.variantAppearance;

  const host = document.createElement('div');
  document.body.append(host);
  const guide = new PlayGuideCtrl('jungle', () => {});
  guide.open = true;
  const ctrl = makeFakeCtrl(guide, { variant: 'jungle', color: 'black' });
  const vnode = patch(host, renderPlayGuide(ctrl)!);

  try {
    assert.equal(
      document.querySelector('.play-guide__piece[data-role="elephant"] img')?.getAttribute('src'),
      '/assets/images/jungle/characters/indigo-elephant.svg',
    );
  } finally {
    guide.destroy();
    (vnode.elm as HTMLElement | undefined)?.remove();
  }
});

test('Banqi guide omits theme selector/settings, shows all 7 Red+Black piece ranks and Banqi rules', () => {
  const triggerHost = document.createElement('div');
  const panelHost = document.createElement('div');
  document.body.append(triggerHost, panelHost);
  let triggerVnode: any = triggerHost;
  let panelVnode: any = panelHost;

  const ctrl = makeFakeCtrl(undefined, { variant: 'banqi', color: 'white' });
  const redraw = () => {
    triggerVnode = patch(triggerVnode, renderPlayGuideSideCard(ctrl)!);
    panelVnode = patch(panelVnode, renderPlayGuide(ctrl)!);
  };
  const guide = new PlayGuideCtrl('banqi', redraw);
  ctrl.playGuide = guide;
  redraw();

  try {
    const sideToggle = () =>
      document.querySelector<HTMLButtonElement>('.play-guide-side-slot .play-guide__toggle')!;
    const panelToggle = () =>
      document.querySelector<HTMLButtonElement>('#round-play-guide .play-guide__toggle')!;
    assert.equal(sideToggle().getAttribute('aria-expanded'), 'false');
    assert.equal(
      sideToggle().querySelector('.play-guide__title')?.textContent?.trim(),
      baseI18n.banqiPlayGuide,
    );
    assert.ok(sideToggle().querySelector('svg.play-guide__chevron'));

    sideToggle().click();
    assert.equal(guide.open, true);
    assert.equal(panelToggle().getAttribute('aria-expanded'), 'true');
    assert.ok(document.querySelector('section.play-guide.play-guide--banqi.open#round-play-guide'));
    // Banqi guide must NOT render theme selector or Jungle settings
    assert.equal(document.querySelector('.play-guide__settings'), null);
    assert.equal(document.querySelector('.play-guide__presets'), null);

    // 7 ranks (7 General -> 1 Soldier), each showing both Red (white) and Black active pieces
    const rows = [...document.querySelectorAll<HTMLElement>('.play-guide__banqi-row')];
    assert.equal(rows.length, 7);
    assert.deepEqual(
      rows.map(el => Number(el.dataset.rank)),
      BANQI_PIECE_RANKS.map(p => p.rank),
    );
    assert.ok(rows[0].querySelector('piece.k-piece.white'));
    assert.ok(rows[0].querySelector('piece.k-piece.black'));
    assert.equal(rows[0].querySelector('.play-guide__count')?.textContent, '×1');
    assert.equal(rows[5].querySelector('.play-guide__badge')?.textContent, baseI18n.banqiGuideCannonBadge);
    assert.equal(rows[6].querySelector('.play-guide__badge')?.textContent, baseI18n.banqiGuideSoldierBadge);
    assert.equal(rows[6].querySelector('.play-guide__count')?.textContent, '×5');

    // Objective + 5 Banqi rules
    const objective = document.querySelector('.play-guide__objective')?.textContent ?? '';
    assert.ok(objective.includes(baseI18n.banqiObjectiveText));
    const rules = [...document.querySelectorAll('.play-guide__rules li')].map(li => li.textContent ?? '');
    assert.equal(rules.length, 5);
    assert.ok(rules[0].includes('32 pieces'));
    assert.ok(rules[2].includes('Soldier (1) can capture General (7)'));
    assert.ok(rules[3].includes('jumping over exactly one piece'));
    assert.ok(rules[4].includes('30 consecutive moves'));

    // Clicking the disclosure header collapses cleanly back to the left-rail card
    panelToggle().click();
    assert.equal(guide.open, false);
    assert.equal(sideToggle().getAttribute('aria-expanded'), 'false');
    assert.equal(document.querySelector('#round-play-guide-body'), null);
  } finally {
    guide.destroy();
    triggerHost.remove();
    panelHost.remove();
    document.querySelector('.play-guide-side-slot')?.remove();
    document.querySelector('.play-guide-slot')?.remove();
  }
});

test('Banqi turn indicator shows Red/Black general only after player color is determined', () => {
  const makeBanqiClockCtrl = (fen: string, playerColor: 'white' | 'black', turnColor: 'white' | 'black') =>
    ({
      playerAt: (pos: 'top' | 'bottom') => ({
        color: pos === 'bottom' ? playerColor : playerColor === 'white' ? 'black' : 'white',
      }),
      data: {
        game: {
          variant: { key: 'banqi' },
          status: { id: 20 },
          player: turnColor,
          turns: 1,
        },
        player: { color: playerColor, spectator: false },
        steps: [{ ply: 0, fen }],
      },
    }) as any;

  // Before first flip: assigned is '-' -> plain "Your turn", no General piece
  const beforeFlip = makeBanqiClockCtrl(
    '****/****/****/****/****/****/****/**** w banqi - 0 1 KAABBRRNNCCPPPPPkaabbrrnnccppppp',
    'white',
    'white',
  );
  assert.equal(banqiPlayerArmy(beforeFlip), undefined);
  const host1 = document.createElement('div');
  document.body.append(host1);
  const v1 = patch(host1, anyClockView(beforeFlip, 'bottom') as any);
  try {
    assert.equal(document.querySelector('.rclock-banqi-army'), null);
    assert.equal(document.querySelector('.rclock-turn__text')?.textContent, 'Your turn');
  } finally {
    (v1.elm as HTMLElement | undefined)?.remove();
  }

  // After first flip assigns first seat Red: Red General + "You play the Red pieces" + "Your turn"
  const redAssigned = makeBanqiClockCtrl(
    '****/****/****/*B**/****/****/****/**** w banqi r 0 1 KAABRRNNCCPPPPPkaabbrrnnccppppp',
    'white',
    'white',
  );
  assert.equal(banqiPlayerArmy(redAssigned), 'red');
  const host2 = document.createElement('div');
  document.body.append(host2);
  const v2 = patch(host2, anyClockView(redAssigned, 'bottom') as any);
  try {
    assert.ok(document.querySelector('.rclock-banqi-army piece.k-piece.white'));
    assert.equal(document.querySelector('.rclock-banqi-army__side')?.textContent, 'You play the Red pieces');
    assert.equal(document.querySelector('.rclock-banqi-army__turn')?.textContent, 'Your turn');
  } finally {
    (v2.elm as HTMLElement | undefined)?.remove();
  }

  // Second seat when first seat got Red -> Black General + "You play the black pieces"
  const blackAssigned = makeBanqiClockCtrl(
    '****/****/****/*B**/****/****/****/**** w banqi r 0 1 KAABRRNNCCPPPPPkaabbrrnnccppppp',
    'black',
    'white',
  );
  assert.equal(banqiPlayerArmy(blackAssigned), 'black');
  const host3 = document.createElement('div');
  document.body.append(host3);
  const v3 = patch(host3, anyClockView(blackAssigned, 'bottom') as any);
  try {
    assert.ok(document.querySelector('.rclock-banqi-army piece.k-piece.black'));
    assert.equal(
      document.querySelector('.rclock-banqi-army__side')?.textContent,
      'You play the black pieces',
    );
    assert.equal(document.querySelector('.rclock-banqi-army__turn'), null);
  } finally {
    (v3.elm as HTMLElement | undefined)?.remove();
  }
});
