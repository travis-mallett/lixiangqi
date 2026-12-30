import { licon } from '../licon';
import { bind, hl, type VNode } from '../view';

export const notebookHeader = (options: {
  committed: boolean;
  disabled: boolean;
  toggle(): void;
  exit(): void;
}): VNode =>
  hl('header.game-notebook__header.xiangqi-engine', [
    hl('div.xiangqi-engine__summary', [
      hl('label.xiangqi-engine__switch', { attrs: { title: i18n.site.notebookPremovesHint } }, [
        hl('input', {
          attrs: {
            type: 'checkbox',
            role: 'switch',
            disabled: options.disabled,
            'aria-label': i18n.site.notebookPremoves,
          },
          props: { checked: options.committed },
          hook: bind('change', event => {
            // Keep the switch authoritative while the server accepts the change.
            const input = event.target as HTMLInputElement;
            input.checked = !input.checked;
            options.toggle();
          }),
        }),
        hl('span', { attrs: { 'aria-hidden': true } }),
      ]),
      hl('div.xiangqi-engine__identity', [
        notebookHeading(),
        hl('small', options.committed ? i18n.site.notebookPlanActive : i18n.site.notebookPlanPaused),
      ]),
      hl('button.xiangqi-icon-button', {
        attrs: {
          type: 'button',
          'data-icon': licon.X,
          title: i18n.site.exitAnalysis,
          'aria-label': i18n.site.exitAnalysis,
        },
        hook: bind('click', options.exit),
      }),
    ]),
  ]);

export async function retractGameNotebook(): Promise<void> {
  const animations = [...document.querySelectorAll('.game-notebook, .game-notebook__board')].map(el =>
    el.animate(
      el.classList.contains('game-notebook')
        ? [
            { maxHeight: `${el.getBoundingClientRect().height}px`, opacity: 1 },
            { maxHeight: '8em', opacity: 0 },
          ]
        : [{ opacity: 1 }, { opacity: 0 }],
      { duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350, fill: 'forwards' },
    ),
  );
  await Promise.all(animations.map(a => a.finished));
}

export const notebookHeading = (): VNode =>
  hl('strong', [
    i18n.site.analysisNotebook,
    hl('span.game-notebook__info', {
      attrs: {
        tabindex: 0,
        role: 'img',
        'data-icon': licon.InfoCircle,
        title: i18n.site.notebookHint,
        'aria-label': i18n.site.notebookHint,
      },
    }),
  ]);

export interface InGameAnalysis {
  localReply(ply: number): string | undefined;
  disarmGuestPlan(): void;
  follows(ply: number, uci: string, fen: string): boolean;
  navigate(direction: 'first' | 'previous' | 'next' | 'last'): void;
  board(): VNode;
  panel(): VNode;
  refresh(): Promise<void>;
  syncForecasts(version?: number): Promise<void>;
  readonly notesConflict: boolean;
  close(): Promise<boolean>;
}
export interface InGameAnalysisOptions {
  gameId: string;
  userId?: string;
  redraw(): void;
  exit(): void;
}
