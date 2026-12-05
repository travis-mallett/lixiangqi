export default function menuKeyboardInteractions(): void {
  const menu = document.getElementById('topnav');
  if (!menu) return;

  const desktopMenu = window.matchMedia('(min-width: 1020px)');
  menu.addEventListener('click', event => {
    if (!desktopMenu.matches || !(event instanceof PointerEvent) || event.pointerType !== 'touch') return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('section > a');
    if (!link) return;
    event.preventDefault();
    link.parentElement!.classList.remove('dismissed');
    link.focus();
  });

  menu.addEventListener('keydown', event => {
    const target = event.target as HTMLElement;
    const section = target.closest('section');
    if (!section) return;
    if (!desktopMenu.matches) {
      if (event.key !== 'Escape') return;
      const toggle = document.querySelector<HTMLInputElement>('#tn-tg');
      if (toggle?.checked) {
        toggle.click();
        toggle.focus();
        event.preventDefault();
      }
      return;
    }
    const heading = section.querySelector<HTMLAnchorElement>(':scope > a');
    if (event.key === 'Escape') {
      heading?.focus();
      section.classList.add('dismissed');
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
