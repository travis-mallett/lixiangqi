import { type LooseVNode, hl, onInsert } from '@/view/snabbdom';

interface BranchHost {
  redraw(): void;
}

export function toggleBranchMenu(ctrl: BranchHost): void {
  branchMenuOpen.set(ctrl, !branchMenuOpen.get(ctrl));
}

const branchMenuOpen = new WeakMap<BranchHost, boolean>();
const branchMenuDismissCleanups = new WeakMap<HTMLElement, () => void>();

const BRANCH_TRIGGER_SVG =
  '<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<circle cx="6" cy="4.5" r="2"/>' +
  '<circle cx="14.5" cy="6.5" r="2"/>' +
  '<circle cx="6" cy="15.5" r="2"/>' +
  '<path d="M6 6.5v7"/>' +
  '<path d="M6 13.5c0-3.2 2.4-4.5 6.5-5.6"/>' +
  '</svg>';

const BRANCH_PREV_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5"/>' +
  '<path d="M4 15.5V19a1 1 0 0 0 1 1h3.5"/>' +
  '<path d="M20 15.5V19a1 1 0 0 1-1 1h-3.5"/>' +
  '<circle cx="17.5" cy="6.5" r="2.75"/>' +
  '<path d="M7.5 16.5L13.5 10.5"/>' +
  '<path d="M9.5 10.5h4v4"/>' +
  '</svg>';

const BRANCH_NEXT_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<path d="M4 8.5V5a1 1 0 0 1 1-1h3.5"/>' +
  '<path d="M20 8.5V5a1 1 0 0 0-1-1h-3.5"/>' +
  '<path d="M4 15.5V19a1 1 0 0 0 1 1h3.5"/>' +
  '<circle cx="17.5" cy="17.5" r="2.75"/>' +
  '<path d="M7.5 7.5L13.5 13.5"/>' +
  '<path d="M13.5 9.5v4h-4"/>' +
  '</svg>';

export function renderBranchNav(
  ctrl: BranchHost,
  canPrevBranch: boolean,
  canNextBranch: boolean,
): LooseVNode {
  const isOpen = !!branchMenuOpen.get(ctrl);
  const label = `${i18n.site.keyPreviousBranch} / ${i18n.site.keyNextBranch}`;
  return hl(
    'div.analyse__branch-nav',
    {
      class: { open: isOpen },
      hook: {
        ...onInsert<HTMLElement>(container => {
          const onPointerDown = (e: PointerEvent) => {
            if (!branchMenuOpen.get(ctrl)) return;
            if (e.target instanceof Node && container.contains(e.target)) return;
            branchMenuOpen.set(ctrl, false);
            ctrl.redraw();
          };
          const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || !branchMenuOpen.get(ctrl)) return;
            branchMenuOpen.set(ctrl, false);
            ctrl.redraw();
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          document.addEventListener('keydown', onKeyDown);
          branchMenuDismissCleanups.set(container, () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
          });
        }),
        destroy(vnode) {
          const container = vnode.elm as HTMLElement | undefined;
          if (container) {
            branchMenuDismissCleanups.get(container)?.();
            branchMenuDismissCleanups.delete(container);
          }
          branchMenuOpen.delete(ctrl);
        },
      },
    },
    [
      hl('button.fbt.move.analyse__branch-btn', {
        class: { active: isOpen },
        attrs: {
          type: 'button',
          disabled: !canPrevBranch && !canNextBranch,
          'data-act': 'branch-menu',
          title: label,
          'aria-label': label,
          'aria-haspopup': 'true',
          'aria-expanded': String(isOpen),
        },
        props: { innerHTML: BRANCH_TRIGGER_SVG },
      }),
      isOpen &&
        hl(
          'div.analyse__branch-popover',
          {
            attrs: { role: 'menu', 'aria-label': label },
          },
          [
            hl(
              'button.analyse__branch-option',
              {
                attrs: {
                  type: 'button',
                  role: 'menuitem',
                  disabled: !canPrevBranch,
                  'data-act': 'branch-prev',
                  title: i18n.site.keyPreviousBranch,
                },
              },
              [
                hl('span.analyse__branch-option-icon', { props: { innerHTML: BRANCH_PREV_SVG } }),
                hl('span.analyse__branch-option-label', i18n.site.keyPreviousBranch),
              ],
            ),
            hl(
              'button.analyse__branch-option',
              {
                attrs: {
                  type: 'button',
                  role: 'menuitem',
                  disabled: !canNextBranch,
                  'data-act': 'branch-next',
                  title: i18n.site.keyNextBranch,
                },
              },
              [
                hl('span.analyse__branch-option-icon', { props: { innerHTML: BRANCH_NEXT_SVG } }),
                hl('span.analyse__branch-option-label', i18n.site.keyNextBranch),
              ],
            ),
          ],
        ),
    ],
  );
}
