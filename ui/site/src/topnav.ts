export default function initTopnav(): void {
  const menu = document.getElementById('topnav');
  if (!menu) return;

  const toggle = document.querySelector<HTMLInputElement>('#tn-tg');
  // Follow the rendered breakpoint, including fractional viewport widths at browser zoom.
  const desktopMenu = () => !toggle?.getClientRects().length;
  if (toggle) {
    const closeOutside = (event: FocusEvent) => {
      if (event.target !== toggle && !menu.contains(event.target as Node)) toggle.click();
    };
    const navigate = (event: KeyboardEvent) => {
      if (!toggle.checked) return;
      if (event.key === 'Escape') {
        toggle.click();
        toggle.focus({ preventScroll: true });
        event.preventDefault();
        event.stopPropagation();
      } else if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        // Skip the intervening title. Some WebKit configurations skip all links on Tab.
        // Keep the two boundaries open so focus can leave the drawer in either direction.
        const order: HTMLElement[] = [
          toggle,
          ...Array.from(menu.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(
            a => a.getClientRects().length,
          ),
        ];
        const index = order.indexOf(event.target as HTMLElement);
        const next = order[index + (event.shiftKey ? -1 : 1)];
        if (index < 0 || !next) return;
        next.focus({ preventScroll: next === toggle });
        event.preventDefault();
      }
    };
    const blockOutside = (event: TouchEvent) => {
      // On iOS overflow: hidden alone does not keep the background still.
      if (!menu.contains(event.target as Node)) event.preventDefault();
    };
    const sync = () => {
      if (toggle.checked && desktopMenu()) toggle.checked = false;
      document.body.classList.toggle('masked', toggle.checked);
      if (toggle.checked) {
        // WebKit can activate a label without focusing its checkbox. Keep Tab and
        // Escape in this drawer, preserving a focused link across resizes.
        if (!menu.contains(document.activeElement)) toggle.focus({ preventScroll: true });
        document.body.addEventListener('touchmove', blockOutside, { passive: false });
        document.addEventListener('focusin', closeOutside);
      } else {
        document.body.removeEventListener('touchmove', blockOutside);
        document.removeEventListener('focusin', closeOutside);
      }
    };
    toggle.addEventListener('change', sync);
    toggle.addEventListener('keydown', navigate);
    menu.addEventListener('keydown', navigate);
    new ResizeObserver(() => {
      if (toggle.checked) sync();
    }).observe(toggle);
    if (toggle.checked) sync();
  }

  menu.addEventListener('click', event => {
    if (!(event instanceof PointerEvent) || event.pointerType !== 'touch' || !desktopMenu()) return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('section > a');
    if (!link) return;
    event.preventDefault();
    link.parentElement!.classList.remove('dismissed');
    link.focus();
  });

  menu.addEventListener('keydown', event => {
    if (!desktopMenu()) return;
    const target = event.target as HTMLElement;
    const section = target.closest('section');
    if (!section) return;
    const heading = section.querySelector<HTMLAnchorElement>(':scope > a');
    if (!heading) return;
    if (event.key === 'Escape') {
      heading.focus();
      section.classList.add('dismissed');
      event.stopPropagation();
    } else if (target === heading && (event.code === 'Space' || event.key === 'ArrowDown')) {
      section.classList.remove('dismissed');
      section.querySelector<HTMLElement>(':scope > div a[href]')?.focus();
    } else return;
    event.preventDefault();
  });

  menu.addEventListener('focusout', event => {
    const section = (event.target as HTMLElement).closest('section');
    if (!(event.relatedTarget instanceof Node) || !section?.contains(event.relatedTarget))
      section?.classList.remove('dismissed');
  });
}
