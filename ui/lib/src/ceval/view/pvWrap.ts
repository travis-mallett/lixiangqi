import { preventRepeatedEnter } from '@/view/controls';

export function initPvWrapToggle(button: HTMLButtonElement): void {
  button.type = 'button';
  button.setAttribute('aria-label', i18n.site.toggleAnalysisLineWrapping);
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('keydown', preventRepeatedEnter);
  button.addEventListener('click', () => {
    const nowrap = button.closest('.pv')!.classList.toggle('pv--nowrap');
    button.setAttribute('aria-pressed', String(!nowrap));
  });
}
