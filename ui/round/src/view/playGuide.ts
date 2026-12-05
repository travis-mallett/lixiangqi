import { attributesModule, classModule, h, init, type VNode } from 'snabbdom';

import { blurIfPrimaryClick } from 'lib';
import { playable } from 'lib/game';
import { jieqiRoleName } from 'lib/game/roleName';
import { licon } from 'lib/licon';
import { bind, dataIcon, hl, type LooseVNode } from 'lib/view';

import type RoundController from '../ctrl';
import {
  BANQI_PIECE_RANKS,
  JUNGLE_PIECE_RANKS,
  JUNGLE_THEME_PRESETS,
  jungleBoardImage,
  junglePieceImage,
  type JungleThemePreset,
  type PlayGuideVariant,
} from '../playGuide';

const GUIDE_ID = 'round-play-guide';
const TITLE_ID = 'round-play-guide-title';
const BODY_ID = 'round-play-guide-body';
const SOUNDS_INPUT_ID = 'cmn-tg-jungle-guide-sounds';

function renderSoundToggle(ctrl: RoundController, checked: boolean, disabled: boolean) {
  const guide = ctrl.playGuide!;
  const syncChecked = (elm: Node | undefined) => {
    if (elm && 'checked' in elm) (elm as HTMLInputElement).checked = checked;
  };
  return hl('div.play-guide__setting-row', [
    hl(
      'label.play-guide__setting-label',
      {
        attrs: {
          for: SOUNDS_INPUT_ID,
          title: i18n.site.jungleAnimalCalls,
          ...dataIcon(checked ? licon.Voice : licon.Mute),
        },
      },
      i18n.site.jungleAnimalSounds,
    ),
    h('span.cmn-toggle', { attrs: { role: 'button' } }, [
      h(`input#${SOUNDS_INPUT_ID}`, {
        attrs: { type: 'checkbox', checked, disabled },
        hook: {
          insert: vnode => {
            syncChecked(vnode.elm);
            vnode.elm?.addEventListener('click', blurIfPrimaryClick);
            vnode.elm?.addEventListener('change', e => {
              void guide.setAnimalSounds((e.target as HTMLInputElement).checked);
            });
          },
          update: (_, vnode) => syncChecked(vnode.elm),
        },
      }),
      h('label', { attrs: { for: SOUNDS_INPUT_ID } }),
    ]),
  ]);
}

function renderPresetButton(ctrl: RoundController, preset: JungleThemePreset, side: 'red' | 'black') {
  const guide = ctrl.playGuide!;
  const active = guide.isPresetActive(preset);
  const fullLabel = preset.fullLabel();
  return hl(
    `button.play-guide__preset.play-guide__preset--${preset.id}`,
    {
      class: { active },
      attrs: {
        type: 'button',
        title: fullLabel,
        'aria-label': fullLabel,
        'aria-pressed': String(active),
        disabled: guide.saving,
      },
      hook: bind('click', () => {
        void guide.selectPreset(preset);
      }),
    },
    [
      hl('span.play-guide__thumb', [
        h('img.play-guide__thumb-board', {
          attrs: { src: jungleBoardImage(preset.boardTheme), alt: '', loading: 'lazy' },
        }),
        h('img.play-guide__thumb-piece', {
          attrs: { src: junglePieceImage(preset.pieceSet, side, 'lion'), alt: '', loading: 'lazy' },
        }),
      ]),
      hl('span.play-guide__preset-name', preset.shortLabel()),
      hl('span.play-guide__preset-style', preset.styleLabel()),
    ],
  );
}

function renderJunglePieceTable(pieceSet: string, side: 'red' | 'black') {
  return hl('div.play-guide__section', [
    hl('div.play-guide__section-head', [
      hl('h3', i18n.site.junglePieceRanks),
      hl('span.play-guide__hint', i18n.site.jungleStrongestToWeakest),
    ]),
    hl(
      'div.play-guide__ranks',
      { attrs: { role: 'list', 'aria-label': i18n.site.junglePieceRanks } },
      JUNGLE_PIECE_RANKS.map(piece => {
        const name = piece.label();
        return hl(
          'div.play-guide__piece',
          { key: piece.role, attrs: { role: 'listitem', 'data-role': piece.role, 'data-rank': piece.rank } },
          [
            hl('span.play-guide__rank', String(piece.rank)),
            h('img.play-guide__piece-img', {
              attrs: {
                src: junglePieceImage(pieceSet, side, piece.role),
                alt: '',
                'aria-hidden': 'true',
              },
            }),
            hl('span.play-guide__piece-name', name),
          ],
        );
      }),
    ),
  ]);
}

function renderBanqiPieceTable() {
  return hl('div.play-guide__section', [
    hl('div.play-guide__section-head', [
      hl('h3', i18n.site.junglePieceRanks),
      hl('span.play-guide__hint', i18n.site.banqiStrongestToWeakest),
    ]),
    hl(
      'div.play-guide__banqi-ranks',
      { attrs: { role: 'list', 'aria-label': i18n.site.junglePieceRanks } },
      BANQI_PIECE_RANKS.map(piece => {
        const name = jieqiRoleName(piece.role);
        return hl(
          'div.play-guide__banqi-row',
          { key: piece.role, attrs: { role: 'listitem', 'data-role': piece.role, 'data-rank': piece.rank } },
          [
            hl('span.play-guide__rank', String(piece.rank)),
            hl('span.play-guide__banqi-pair', [
              hl(`piece.${piece.letter}-piece.white.play-guide__banqi-piece`, {
                attrs: { 'aria-hidden': 'true' },
              }),
              hl(`piece.${piece.letter}-piece.black.play-guide__banqi-piece`, {
                attrs: { 'aria-hidden': 'true' },
              }),
            ]),
            hl('span.play-guide__piece-name', name),
            piece.badge && hl('span.play-guide__badge', piece.badge()),
            hl('span.play-guide__count', `×${piece.count}`),
          ],
        );
      }),
    ),
  ]);
}

function renderRules(objectiveText: string, rules: ReadonlyArray<readonly [string, string]>) {
  return hl('div.play-guide__section.play-guide__rules-section', [
    hl('p.play-guide__objective', [hl('strong', i18n.site.jungleObjectiveLabel), ' ', objectiveText]),
    hl(
      'ul.play-guide__rules',
      rules.map(([lead, text]) => hl('li', [hl('strong', lead), ' ', text])),
    ),
  ]);
}

function renderJungleBody(ctrl: RoundController) {
  const guide = ctrl.playGuide!;
  const appearance = guide.appearance();
  const animalSounds = guide.animalSounds();
  const side: 'red' | 'black' = ctrl.data.player.color === 'black' ? 'black' : 'red';
  return [
    hl('div.play-guide__settings', [
      renderSoundToggle(ctrl, animalSounds, guide.saving),
      hl(
        'div.play-guide__presets',
        { attrs: { role: 'group', 'aria-label': i18n.site.jungleThemePresets } },
        JUNGLE_THEME_PRESETS.map(preset => renderPresetButton(ctrl, preset, side)),
      ),
      guide.error && hl('p.play-guide__error', { attrs: { role: 'status' } }, guide.error),
    ]),
    renderJunglePieceTable(appearance.pieceSet, side),
    renderRules(i18n.site.jungleObjectiveText, [
      [i18n.site.jungleRuleRanksLead, i18n.site.jungleRuleRanks],
      [i18n.site.jungleRuleTrapsLead, i18n.site.jungleRuleTraps],
      [i18n.site.jungleRuleRatElephantLead, i18n.site.jungleRuleRatElephant],
      [i18n.site.jungleRuleRatWaterLead, i18n.site.jungleRuleRatWater],
      [i18n.site.jungleRuleRiverJumpLead, i18n.site.jungleRuleRiverJump],
    ]),
  ];
}

function renderBanqiBody() {
  return [
    renderBanqiPieceTable(),
    renderRules(i18n.site.banqiObjectiveText, [
      [i18n.site.banqiRuleSetupLead, i18n.site.banqiRuleSetup],
      [i18n.site.banqiRuleRanksLead, i18n.site.banqiRuleRanks],
      [i18n.site.banqiRuleSoldierLead, i18n.site.banqiRuleSoldier],
      [i18n.site.banqiRuleCannonLead, i18n.site.banqiRuleCannon],
      [i18n.site.banqiRuleDrawsLead, i18n.site.banqiRuleDraws],
    ]),
  ];
}

const PLAY_GUIDE_BODIES: Readonly<Record<PlayGuideVariant, (ctrl: RoundController) => LooseVNode[]>> = {
  jungle: renderJungleBody,
  banqi: renderBanqiBody,
};

function renderChevron() {
  return h(
    'svg.play-guide__chevron',
    {
      attrs: {
        viewBox: '0 0 16 16',
        width: '16',
        height: '16',
        'aria-hidden': 'true',
      },
    },
    [
      h('path', {
        attrs: {
          d: 'M4 6l4 4 4-4',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': '1.8',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
      }),
    ],
  );
}

function renderCardHeader(title: string, expanded: boolean, onClick: () => void) {
  return hl('h2.play-guide__heading', [
    hl(
      'button.play-guide__toggle',
      {
        attrs: {
          type: 'button',
          'aria-expanded': String(expanded),
          'aria-controls': expanded ? BODY_ID : GUIDE_ID,
        },
        hook: bind('click', onClick),
      },
      [
        hl(
          'span.play-guide__title',
          { attrs: { ...(expanded ? { id: TITLE_ID } : {}), ...dataIcon(licon.Book) } },
          title,
        ),
        renderChevron(),
      ],
    ),
  ]);
}

export function renderPlayGuideSideCard(ctrl: RoundController): VNode | undefined {
  const guide = ctrl.playGuide;
  if (!guide) return undefined;
  const title = guide.title();
  return hl(
    'div.play-guide-side-slot',
    {
      class: { open: guide.open },
    },
    !guide.open
      ? [
          hl(`section.play-guide.play-guide--${guide.variant}`, { attrs: { 'aria-label': title } }, [
            renderCardHeader(title, false, () => guide.toggle(true)),
          ]),
        ]
      : [],
  );
}

export function mountPlayGuideSideCard(ctrl: RoundController): { redraw: () => void; destroy: () => void } {
  if (!ctrl.playGuide) return { redraw() {}, destroy() {} };
  const side = document.querySelector<HTMLElement>('main.round > .round__side');
  if (!side) return { redraw() {}, destroy() {} };

  const patch = init([classModule, attributesModule]);
  const host = document.createElement('div');
  const meta = side.querySelector<HTMLElement>('.game__meta');
  if (meta) meta.after(host);
  else side.prepend(host);

  let vnode: VNode = patch(host, renderPlayGuideSideCard(ctrl)!);
  let destroyed = false;
  return {
    redraw() {
      if (destroyed) return;
      const next = renderPlayGuideSideCard(ctrl);
      if (next) vnode = patch(vnode, next);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      (vnode.elm as HTMLElement | undefined)?.remove();
    },
  };
}

export function renderPlayGuideMobileButton(ctrl: RoundController): LooseVNode {
  const guide = ctrl.playGuide;
  if (!guide) return undefined;
  const title = guide.title();
  return hl('button.fbt.play-guide-mobile-btn', {
    class: { active: guide.open },
    attrs: {
      type: 'button',
      title,
      'aria-label': title,
      'aria-expanded': String(guide.open),
      'aria-controls': GUIDE_ID,
      ...dataIcon(licon.Book),
    },
    hook: bind('click', () => guide.toggle()),
  });
}

export function renderPlayGuide(ctrl: RoundController): LooseVNode {
  const guide = ctrl.playGuide;
  if (!guide) return undefined;
  const title = guide.title();
  const activePlay = playable(ctrl.data);

  return hl(
    'div.play-guide-slot',
    {
      class: {
        open: guide.open,
        'play-guide-slot--playing': activePlay,
      },
    },
    [
      guide.open &&
        hl('div.play-guide__backdrop', {
          attrs: { 'aria-hidden': 'true' },
          hook: bind('click', () => guide.close()),
        }),
      guide.open &&
        hl(
          `section.play-guide.play-guide--${guide.variant}.open`,
          {
            attrs: {
              id: GUIDE_ID,
              'aria-labelledby': TITLE_ID,
            },
          },
          [
            renderCardHeader(title, true, () => guide.close()),
            hl('div.play-guide__body', { attrs: { id: BODY_ID } }, PLAY_GUIDE_BODIES[guide.variant](ctrl)),
          ],
        ),
    ],
  );
}
