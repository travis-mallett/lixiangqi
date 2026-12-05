import { hl } from 'lib/view';
import type { PickerVariant } from 'lib/view/variantChoices';
import { VariantPicker } from 'lib/view/variantPicker';

import type SetupController from '@/setupCtrl';

const pickers = new WeakMap<Node, VariantPicker>();

export const variantPicker = (setupCtrl: SetupController) => {
  const value = () => (setupCtrl.variant() === 'standard' ? 'xiangqi' : setupCtrl.variant()) as PickerVariant;
  return hl('div.variant.label-select', [
    hl('label', { attrs: { for: 'sf_variant' } }, i18n.site.variant),
    hl('div.variant-picker', {
      hook: {
        insert: vnode => {
          const picker = new VariantPicker(
            value(),
            variant => setupCtrl.variant(variant === 'xiangqi' ? 'standard' : variant),
            'sf_variant',
          );
          pickers.set(vnode.elm!, picker);
          vnode.elm!.appendChild(picker.element);
        },
        postpatch: (_, vnode) => pickers.get(vnode.elm!)!.update(value(), setupCtrl.loading),
        destroy: vnode => pickers.get(vnode.elm!)?.destroy(),
      },
    }),
    setupCtrl.ratedPool() &&
      setupCtrl.timeControl.mode() !== 'correspondence' &&
      hl('label.setup-rated', { attrs: { for: 'sf_rated' } }, [
        hl('input#sf_rated', {
          attrs: {
            type: 'checkbox',
            disabled: !setupCtrl.root.me || setupCtrl.loading,
            title: !setupCtrl.root.me ? i18n.site.signIn : false,
          },
          props: { checked: setupCtrl.rated },
          on: { change: (e: Event) => setupCtrl.setRated((e.target as HTMLInputElement).checked) },
        }),
        i18n.site.rated,
      ]),
  ]);
};
