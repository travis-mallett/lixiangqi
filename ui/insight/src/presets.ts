import { h } from 'snabbdom';

import { licon } from 'lib/licon';
import { bind, dataIcon } from 'lib/view';

import type Ctrl from './ctrl';
import type { Preset } from './interfaces';

export default function (ctrl: Ctrl) {
  return h(
    'div.box.presets',
    (ctrl.ui.asMod ? modPresets : basePresets).map(p =>
      h(
        'a.preset.text',
        {
          class: { active: ctrl.makeUrl(p.dimension, p.metric, p.filters) === ctrl.makeCurrentUrl() },
          attrs: dataIcon(licon.Target),
          hook: bind('click', () => ctrl.setQuestion(p)),
        },
        p.name,
      ),
    ),
  );
}

const basePresets: Preset[] = [
  {
    get name() {
      return i18n.insight.insightPresetRatingGain;
    },
    dimension: 'opponentStrength',
    metric: 'ratingDiff',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetMoveSpeed;
    },
    dimension: 'piece',
    metric: 'movetime',
    filters: {
      variant: ['bullet', 'blitz'],
    },
  },
  {
    get name() {
      return i18n.insight.insightPresetSideAccuracy;
    },
    dimension: 'color',
    metric: 'accuracy',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetPunishBlunders;
    },
    dimension: 'phase',
    metric: 'awareness',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetMaterialImbalance;
    },
    dimension: 'material',
    metric: 'result',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetTimePressure;
    },
    dimension: 'clockPercent',
    metric: 'accuracy',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetOpponentRating;
    },
    dimension: 'variant',
    metric: 'opponentRating',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetOpeningAccuracy;
    },
    dimension: 'piece',
    metric: 'accuracy',
    filters: {
      phase: ['1'],
    },
  },
];

const modPresets: Preset[] = [
  {
    get name() {
      return i18n.insight.insightPresetAcplByDate;
    },
    dimension: 'date',
    metric: 'acpl',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetBlursByDate;
    },
    dimension: 'date',
    metric: 'blurs',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetAcplByBlur;
    },
    dimension: 'blur',
    metric: 'acpl',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetBlursByResult;
    },
    dimension: 'result',
    metric: 'blurs',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetAcplByTimeVariance;
    },
    dimension: 'timeVariance',
    metric: 'acpl',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetBlurByTimeVariance;
    },
    dimension: 'timeVariance',
    metric: 'blurs',
    filters: {},
  },
  {
    get name() {
      return i18n.insight.insightPresetTimeVarianceByDate;
    },
    dimension: 'date',
    metric: 'timeVariance',
    filters: {},
  },
];
