import { requestIdleCallbackSafe } from 'lib';

export function initGlobalChat() {
  const card = document.querySelector<HTMLElement>('.lobby__global-chat__room');
  if (!card) return;
  const section = card.closest<HTMLElement>('.lobby__global-chat') ?? card;
  let loaded = false;
  let observer: IntersectionObserver | undefined;

  const load = () => {
    if (loaded || !card.isConnected) return;
    loaded = true;
    observer?.disconnect();
    void site.asset.loadEsm('msg', { css: 'msg', init: { card } }).catch(() => {
      card.textContent = card.dataset.error ?? '';
    });
  };

  // Load immediately if the user interacts with the chat panel before idle hydration.
  for (const event of ['pointerdown', 'focusin'] as const)
    section.addEventListener(event, load, { once: true, passive: true });

  const observe = () => {
    if (loaded || !card.isConnected) return;
    observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      load();
    });
    observer.observe(card);
  };

  const schedule = () => requestIdleCallbackSafe(observe, 1500);
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
}
