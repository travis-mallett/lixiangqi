import type { PikafishStatus } from 'lib/ceval/engines/pikafishBrowser';

type Activity =
  | Extract<PikafishStatus, { state: 'downloading' }>
  | { state: 'evaluating'; depth: number; percent: number };

// Fast operations should finish without replacing the prompt. Only delay the
// message, never the glyph, input readiness, adjudication or opponent's move.
export class FeedbackProgress {
  private timer?: ReturnType<typeof setTimeout>;
  private latest?: Activity;
  visible?: Activity;
  refresh?: () => void;

  constructor(private readonly redraw: () => void) {}

  update(activity: Activity): void {
    if (this.latest?.state !== activity.state) {
      this.clear();
      this.timer = setTimeout(() => {
        this.timer = undefined;
        this.visible = this.latest;
        this.redraw();
      }, 300);
    }
    this.latest = activity;
    if (!this.visible) return;
    this.visible = activity;
    // Keep the latest reading for any normal render. A burst of engine info
    // only needs one text and progress-bar update per 100 ms.
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.refresh?.();
    }, 100);
  }

  engine(status: PikafishStatus): void {
    // Cached network reads skip 'downloading'. Initialization also runs on
    // cache hits, so it isn't evidence of a download.
    if (status.state === 'downloading') this.update(status);
    else if (this.latest?.state === 'downloading') this.clear();
  }

  clear(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.latest = this.visible = undefined;
    this.refresh = undefined;
  }
}
