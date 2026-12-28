import type { Prop } from '@/index';
import { hl, type MaybeVNode, type VNode } from '@/view';

import type { InputValue } from '../interfaces';
import { option } from '../option';
import {
  timeModes,
  sliderTimes,
  incrementVToIncrement,
  daysVToDays,
  type TimeControl,
  type TimeMode,
} from '../timeControl';

const showTime = (v: number) => {
  if (v === 1 / 4) return '¼';
  if (v === 1 / 2) return '½';
  if (v === 3 / 4) return '¾';
  return v.toString();
};

const blindModeTimePickers = (tc: TimeControl, visibleModes: TimeMode[]) => {
  return [
    renderTimeModePicker(tc, visibleModes),
    tc.mode() === 'realTime' &&
      hl('div.time-choice', [
        hl('label', { attrs: { for: 'sf_time' } }, i18n.site.minutesPerSide),
        hl(
          'select#sf_time',
          {
            on: { change: (e: Event) => tc.timeV(parseFloat((e.target as HTMLSelectElement).value)) },
          },
          sliderTimes.map((sliderTime, timeV) =>
            option({ key: timeV.toString(), name: showTime(sliderTime) }, tc.timeV().toString()),
          ),
        ),
      ]),
    tc.mode() === 'realTime' &&
      hl('div.increment-choice', [
        hl('label', { attrs: { for: 'sf_increment' } }, i18n.site.incrementInSeconds),
        hl(
          'select#sf_increment',
          {
            on: {
              change: (e: Event) => tc.incrementV(parseInt((e.target as HTMLSelectElement).value)),
            },
          },
          // 31 because the range below goes from 0 to 30
          Array.from(Array(31).keys()).map(incrementV =>
            option(
              { key: incrementV.toString(), name: incrementVToIncrement(incrementV).toString() },
              tc.incrementV().toString(),
            ),
          ),
        ),
      ]),
    tc.mode() === 'realTime' && renderMoveTime(tc),
    tc.mode() === 'correspondence' &&
      hl('div.days-choice', [
        hl('label', { attrs: { for: 'sf_days' } }, i18n.site.daysPerTurn),
        hl(
          'select#sf_days',
          {
            on: { change: (e: Event) => tc.daysV(parseInt((e.target as HTMLSelectElement).value)) },
          },
          // 7 because the range below goes from 1 to 7
          Array.from(Array(7).keys()).map(daysV =>
            option(
              { key: (daysV + 1).toString(), name: daysVToDays(daysV + 1).toString() },
              tc.daysV().toString(),
            ),
          ),
        ),
      ]),
  ];
};

const renderTimeModePicker = (tc: TimeControl, visibleModes: TimeMode[]) =>
  tc.canSelectMode() &&
  hl('div.label-select', [
    hl('label', { attrs: { for: 'sf_timeMode' } }, i18n.site.timeControl),
    hl(
      'select#sf_timeMode',
      {
        on: {
          change: (e: Event) => {
            console.log('Time mode changed to', (e.target as HTMLSelectElement).value);
            tc.mode((e.target as HTMLSelectElement).value as TimeMode);
          },
        },
      },
      timeModes.filter(m => visibleModes.includes(m.key)).map(timeMode => option(timeMode, tc.mode())),
    ),
  ]);

const inputRange = (
  id: string,
  min: number,
  max: number,
  prop: Prop<InputValue>,
  value: number,
  classes?: Record<string, boolean>,
) =>
  hl('input.range', {
    class: classes,
    attrs: { id, type: 'range', min, max, value: prop(), 'aria-valuetext': value.toString() },
    hook: {
      update: (_: VNode, vnode: VNode) => {
        const el = vnode.elm as HTMLInputElement;
        el.value = prop().toString();
      },
    },
    on: { input: (e: Event) => prop(parseFloat((e.target as HTMLInputElement).value)) },
  });

const numberInput = (id: string, value: number, min: number, max: number, set: (value: number) => void) =>
  hl(`input#${id}.move-time-number`, {
    attrs: { type: 'number', min, max, value },
    props: { value },
    on: { input: (e: Event) => set(Number((e.target as HTMLInputElement).value)) },
  });

const checkbox = (id: string, checked: boolean, set: (checked: boolean) => void) =>
  hl(`input#${id}`, {
    attrs: { type: 'checkbox' },
    props: { checked },
    on: { change: (e: Event) => set((e.target as HTMLInputElement).checked) },
  });

const renderMoveTime = (tc: TimeControl): VNode => {
  const limit = tc.moveTime();
  return hl('div.move-time-control', { class: { failure: !tc.moveTimeValid() } }, [
    hl('label.move-time-toggle', { attrs: { for: 'sf_move_time' } }, [
      checkbox('sf_move_time', !!limit, tc.setMoveTimeEnabled),
      hl('span', i18n.site.timePerMove),
    ]),
    limit &&
      hl('div.move-time-fields', [
        hl('label.move-time-field', { attrs: { for: 'sf_move_time_seconds' } }, [
          hl('span', i18n.site.moveTimeLimit),
          numberInput('sf_move_time_seconds', limit.seconds, 1, 300, tc.setMoveTimeSeconds),
          hl('span', i18n.site.seconds),
        ]),
        hl('label.move-time-toggle.opening', { attrs: { for: 'sf_move_time_first' } }, [
          checkbox('sf_move_time_first', !!limit.first, tc.setFirstMoveTimeEnabled),
          hl('span', i18n.site.differentLimitForOpeningMoves),
        ]),
        limit.first &&
          hl('div.move-time-opening', [
            hl('label', { attrs: { for: 'sf_move_time_first_moves' } }, i18n.site.first),
            numberInput('sf_move_time_first_moves', limit.first.moves, 1, 20, tc.setFirstMoves),
            hl('span', i18n.site.moves),
            numberInput('sf_move_time_first_seconds', limit.first.seconds, 1, 300, tc.setFirstMoveSeconds),
            hl('label', { attrs: { for: 'sf_move_time_first_seconds' } }, i18n.site.secondsEach),
          ]),
      ]),
  ]);
};

export const timePickerAndSliders = (
  tc: TimeControl,
  minimumTimeRequiredIfReal = 0,
  visibleModes: TimeMode[] = tc.modes,
): VNode => {
  if (site.blindMode) return hl('div.config-group', blindModeTimePickers(tc, visibleModes));

  const activeMode = tc.mode();
  const showTabs = tc.canSelectMode();

  const tabs = showTabs
    ? hl(
        'div.tabs-horiz',
        {
          attrs: { role: 'tablist' },
        },
        visibleModes.map(mode =>
          hl(
            'button',
            {
              attrs: { role: 'tab', tabindex: 0, 'aria-selected': String(activeMode === mode) },
              class: { active: activeMode === mode },
              on: {
                click: () => tc.mode(mode),
              },
            },
            timeModes.find(m => m.key === mode)?.name || mode,
          ),
        ),
      )
    : null;

  let panelContent: MaybeVNode = null;

  if (activeMode === 'realTime') {
    const [tcTime, tcIncrement] = [tc.time(), tc.increment()];
    panelContent = hl('div.time-panel', [
      hl('div.sliders-grid', [
        hl('div.slider-container', [
          hl('div.label-row', [
            hl('label', { attrs: { for: 'sf_time' } }, i18n.site.minutesPerSide),
            hl('span.val-box', showTime(tcTime)),
          ]),
          inputRange('sf_time', 0, 38, tc.timeV, tcTime, {
            failure: !tc.realTimeValid(minimumTimeRequiredIfReal),
          }),
        ]),
        hl('div.slider-separator', '+'),
        hl('div.slider-container', [
          hl('div.label-row', [
            hl('span.val-box', tcIncrement.toString()),
            hl('label', { attrs: { for: 'sf_increment' } }, i18n.site.incrementInSeconds),
          ]),
          inputRange('sf_increment', 0, 30, tc.incrementV, tcIncrement, {
            failure: !tc.realTimeValid(minimumTimeRequiredIfReal),
          }),
        ]),
      ]),
      hl(
        'div.presets',
        tc.presets.map(p =>
          hl(
            'button.preset-btn',
            {
              class: {
                active: tc.matchesPreset(p),
              },
              on: {
                click: () => tc.selectPreset(p),
              },
            },
            `${showTime(p.lim)}+${p.inc}`,
          ),
        ),
      ),
      renderMoveTime(tc),
    ]);
  } else if (activeMode === 'correspondence') {
    panelContent = hl('div.time-panel', [
      hl('div.slider-container.full-width', [
        hl('div.label-row', [
          hl('label', { attrs: { for: 'sf_days' } }, i18n.site.daysPerTurn),
          hl('span.val-box', tc.days().toString()),
        ]),
        inputRange('sf_days', 1, 7, tc.daysV, tc.days()),
      ]),
    ]);
  } else if (activeMode === 'unlimited') {
    panelContent = hl('div.time-panel', i18n.site.unlimitedDescription);
  }

  return hl('div.config-group.time-control-tabs', [tabs, panelContent]);
};
