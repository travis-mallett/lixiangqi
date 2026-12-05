import { licon } from '../licon';
import {
  chooseOtherVariant,
  type FilterPickerVariant,
  mainVariants,
  otherVariants,
  variantContent,
  variantLabel,
  type PickerVariant,
} from './variantChoices';

export interface VariantPickerOptions {
  id?: string;
  includeAll?: boolean;
  excludeVariants?: readonly PickerVariant[];
}

let nextId = 0;

/** One keyboard-accessible picker for DOM and Snabbdom consumers. */
export class VariantPicker<Extra extends 'all' = never> {
  readonly element: HTMLDivElement = document.createElement('div');
  readonly button: HTMLButtonElement = document.createElement('button');
  private readonly menu = document.createElement('div');
  private readonly choices = new Map<FilterPickerVariant, HTMLButtonElement>();
  private readonly label = document.createElement('span');
  private readonly allowedOther: PickerVariant[];
  private choosing = false;
  private chooserAbort?: AbortController;
  private destroyed = false;

  constructor(
    value: PickerVariant | NoInfer<Extra>,
    private readonly change: (value: PickerVariant | NoInfer<Extra>) => void,
    idOrOpts?: string | VariantPickerOptions,
  ) {
    const opts: VariantPickerOptions = typeof idOrOpts === 'string' ? { id: idOrOpts } : (idOrOpts ?? {});
    const excluded = new Set<FilterPickerVariant>(opts.excludeVariants);
    this.allowedOther = otherVariants.filter(v => !excluded.has(v));
    const menuId = `variant-picker-${++nextId}`;
    this.element.className = 'variant-picker';
    this.button.id = opts.id ?? menuId + '-button';
    this.button.type = 'button';
    this.button.className = 'variant-picker__button';
    this.button.setAttribute('aria-haspopup', 'listbox');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-label', i18n.site.variant);
    this.button.setAttribute('popovertarget', menuId);
    const arrow = document.createElement('span');
    arrow.dataset.icon = licon.DownTriangle;
    arrow.setAttribute('aria-hidden', 'true');
    this.label.className = 'variant-picker__label';
    this.button.append(this.label, arrow);
    this.menu.id = menuId;
    this.menu.className = 'variant-picker__menu';
    this.menu.setAttribute('popover', 'auto');
    this.menu.setAttribute('role', 'listbox');
    this.menu.setAttribute('aria-label', i18n.site.variant);
    const option = (variant: FilterPickerVariant) => {
      if (variant !== 'all' && excluded.has(variant)) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'option');
      button.dataset.variant = variant;
      button.append(variantContent(variant));
      button.onclick = () => {
        this.close();
        this.change(variant as PickerVariant | Extra);
        this.button.focus();
      };
      this.choices.set(variant, button);
      this.menu.append(button);
    };
    if (opts.includeAll) {
      option('all');
      this.menu.append(document.createElement('hr'));
    }
    option('xiangqi');
    const divider = document.createElement('div');
    divider.className = 'variant-picker__divider';
    divider.setAttribute('role', 'presentation');
    divider.textContent = i18n.site.variants;
    this.menu.append(divider);
    mainVariants.slice(1).forEach(option);
    if (!opts.includeAll) option('fromPosition');
    if (this.allowedOther.length) {
      this.menu.append(document.createElement('hr'));
      const other = document.createElement('button');
      other.type = 'button';
      other.className = 'variant-picker__other';
      other.setAttribute('role', 'option');
      other.setAttribute('aria-haspopup', 'dialog');
      other.textContent = i18n.site.otherVariants;
      other.onclick = () => {
        void this.chooseOther();
      };
      this.menu.append(other);
    }
    this.menu.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') this.positionMenu();
    });
    this.menu.addEventListener('toggle', event => {
      const open = event.newState === 'open';
      this.button.setAttribute('aria-expanded', String(open));
      if (open) this.menu.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    });
    this.menu.onkeydown = event => this.moveFocus(event);
    this.button.onkeydown = event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      this.menu.showPopover();
      this.menu.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
    };
    this.element.append(this.button, this.menu);
    this.update(value);
  }

  update(value: PickerVariant | Extra, disabled = false): void {
    this.label.replaceChildren(variantContent(value));
    this.button.setAttribute('aria-label', `${i18n.site.variant}: ${variantLabel(value)}`);
    this.button.disabled = disabled;
    const fromPos = this.choices.get('fromPosition');
    if (fromPos) fromPos.hidden = value !== 'fromPosition';
    for (const [key, button] of this.choices) button.setAttribute('aria-selected', String(key === value));
    this.menu
      .querySelector('.variant-picker__other')
      ?.setAttribute('aria-selected', String(this.allowedOther.includes(value as PickerVariant)));
    if (disabled) this.close();
  }

  destroy(): void {
    this.destroyed = true;
    this.chooserAbort?.abort();
    this.close();
  }

  private close(): void {
    if (this.button.getAttribute('aria-expanded') === 'true') this.menu.hidePopover();
  }

  private async chooseOther(): Promise<void> {
    if (this.choosing) return;
    this.choosing = true;
    const abort = new AbortController();
    this.chooserAbort = abort;
    this.close();
    try {
      const value = await chooseOtherVariant(this.allowedOther, abort.signal);
      if (!this.destroyed && value) this.change(value);
    } finally {
      if (this.chooserAbort === abort) this.chooserAbort = undefined;
      this.choosing = false;
      if (!this.destroyed) this.button.focus();
    }
  }

  private positionMenu(): void {
    const rect = this.button.getBoundingClientRect();
    const width = Math.min(Math.max(rect.width, 300), window.innerWidth - 16);
    this.menu.style.width = width + 'px';
    this.menu.style.left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8) + 'px';
    const below = window.innerHeight - rect.bottom - 8;
    const above = rect.top - 8;
    this.menu.style.maxHeight = Math.max(below, above) + 'px';
    this.menu.style.top = below >= 320 || below >= above ? rect.bottom + 4 + 'px' : 'auto';
    this.menu.style.bottom =
      below >= 320 || below >= above ? 'auto' : window.innerHeight - rect.top + 4 + 'px';
  }

  private moveFocus(event: KeyboardEvent): void {
    const buttons = [...this.menu.querySelectorAll<HTMLButtonElement>('button')].filter(b => !b.hidden);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      this.button.focus();
      return;
    }
    if (!direction && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    buttons[
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (current + direction + buttons.length) % buttons.length
    ].focus();
  }
}
