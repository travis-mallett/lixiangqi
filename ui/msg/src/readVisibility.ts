import type { Msg } from './interfaces';

export class ReadVisibility {
  private readonly watched = new Map<Element, Msg>();
  private readonly intersecting = new Set<Element>();
  private observer?: IntersectionObserver;

  constructor(private readonly changed: () => void) {}

  watch(el: Element, msg?: Msg) {
    if (!msg) return this.remove(el);
    if (!this.observer)
      this.observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRect.height > 0 && this.watched.has(entry.target))
            this.intersecting.add(entry.target);
          else this.intersecting.delete(entry.target);
        }
        this.changed();
      });
    if (!this.watched.has(el)) this.observer.observe(el);
    this.watched.set(el, msg);
  }

  remove(el: Element) {
    if (this.watched.delete(el)) this.observer?.unobserve(el);
    this.intersecting.delete(el);
  }

  messages() {
    return [...this.intersecting].flatMap(el => this.watched.get(el) ?? []);
  }
}
