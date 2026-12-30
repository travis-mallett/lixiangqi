import { hl, type VNode } from '@/view';

import { colors, type ColorChoice, type ColorProp, sideLabel, sideName } from '../color';
import { option } from '../option';

export const blindModeColorPicker = (colorProp: ColorProp, variant: string): VNode[] => [
  hl('label', { attrs: { for: 'sf_color' } }, sideLabel(variant)),
  hl(
    'select#sf_color',
    {
      on: {
        change: (e: Event) => colorProp((e.target as HTMLSelectElement).value as ColorChoice),
      },
    },
    colors.map(key => option({ key, name: sideName(variant, key) }, colorProp())),
  ),
];

export const colorButtons = (colorProp: ColorProp, variant: string): VNode =>
  hl('div.config-group', [
    hl('div.label', sideLabel(variant)),
    hl(
      'group.radio.color-picker.color-cards',
      colors.map(key =>
        hl('div', [
          hl(`input#color-picker-${key}`, {
            attrs: { name: 'color', type: 'radio', value: key, checked: colorProp() === key },
            on: { change: () => colorProp(key) },
          }),
          hl(`label.card-radio`, { attrs: { for: `color-picker-${key}` } }, [
            variant !== 'banqi' && hl('div.color-picker__button', { class: { [key]: true } }, hl('icon')),
            hl('span.text', sideName(variant, key)),
          ]),
        ]),
      ),
    ),
  ]);
