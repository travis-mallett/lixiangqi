import type { Hooks } from 'snabbdom';

import { createXiangqiBoard, websiteBoardPresentation, xiangqiPosition } from 'lib/board';
import { analysisStartFen } from 'lib/game/startFen';

type PreviewPosition = ReturnType<typeof xiangqiPosition>;
type PreviewBoard = ReturnType<typeof createXiangqiBoard>;

let threeKingdomsPos: Promise<PreviewPosition> | undefined;

async function previewPosition(variant: string): Promise<PreviewPosition> {
  if (variant === 'threeKingdoms') {
    threeKingdomsPos ??= import(site.asset.url('three-kingdoms-engine/main.js')).then(
      ({ ThreeKingdoms: rules }) => {
        const state = rules.diagram(rules.initial()) as {
          turn: string;
          pieces: { location: string; army: string; role: string }[];
        };
        return {
          board: 'threeKingdoms',
          active: state.turn,
          pieces: new Map(
            state.pieces.map(p => [p.location, { face: 'up', participant: p.army, role: p.role }]),
          ),
        };
      },
    );
    return threeKingdomsPos;
  }
  return xiangqiPosition(analysisStartFen(variant));
}

let popoverEl: HTMLDivElement | undefined;
let boardHost: HTMLSpanElement | undefined;
let activeBoard: PreviewBoard | undefined;
let activeTrigger: HTMLElement | undefined;
let activeVariant: string | undefined;
let renderSeq = 0;

function ensurePopover(): HTMLDivElement {
  if (popoverEl?.isConnected) return popoverEl;
  popoverEl = document.createElement('div');
  popoverEl.className = 'hooks__variant-preview';
  popoverEl.setAttribute('aria-hidden', 'true');
  const frame = document.createElement('span');
  frame.className = 'hooks__variant-preview__frame';
  frame.inert = true;
  boardHost = document.createElement('span');
  boardHost.className = 'hooks__variant-preview__board';
  frame.append(boardHost);
  popoverEl.append(frame);
  document.body.append(popoverEl);
  return popoverEl;
}

function positionPopover(trigger: HTMLElement, pop: HTMLDivElement): void {
  const rect = trigger.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const margin = 10;
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(margin, Math.min(window.innerWidth - popRect.width - margin, left));
  let top = rect.top - popRect.height - margin;
  if (top < margin) top = rect.bottom + margin;
  top = Math.max(margin, Math.min(window.innerHeight - popRect.height - margin, top));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function hidePreview(): void {
  renderSeq++;
  activeTrigger = undefined;
  activeVariant = undefined;
  if (activeBoard) {
    activeBoard.destroy();
    activeBoard = undefined;
  }
  if (boardHost) boardHost.replaceChildren();
  popoverEl?.classList.remove('is-visible');
}

function showPreview(trigger: HTMLElement, variant: string): void {
  if (activeTrigger === trigger && activeVariant === variant) return;
  activeTrigger = trigger;
  const pop = ensurePopover();
  pop.classList.add('is-visible');
  positionPopover(trigger, pop);

  if (activeVariant === variant && activeBoard) return;
  activeVariant = variant;
  const seq = ++renderSeq;
  if (activeBoard) {
    activeBoard.destroy();
    activeBoard = undefined;
  }
  boardHost!.replaceChildren();
  void previewPosition(variant)
    .then(position => {
      if (seq !== renderSeq || !boardHost?.isConnected) return;
      activeBoard = createXiangqiBoard(boardHost, position, websiteBoardPresentation({}, 'preview'), {
        mode: 'display',
      });
      if (activeTrigger) positionPopover(activeTrigger, pop);
    })
    .catch(() => {
      if (seq === renderSeq) hidePreview();
    });
}

export function variantPreviewHook(): Hooks {
  let cleanup: (() => void) | undefined;
  return {
    insert(vnode) {
      const table = vnode.elm as HTMLElement;
      const canHover = () =>
        typeof window.matchMedia !== 'function' || window.matchMedia('(hover: hover)').matches;

      const onOver = (e: MouseEvent) => {
        if (!canHover()) return;
        const trigger = (e.target as Element | null)?.closest<HTMLElement>('[data-variant-preview]');
        if (!trigger || !table.contains(trigger)) {
          if (activeTrigger && table.contains(activeTrigger)) hidePreview();
          return;
        }
        const variant = trigger.dataset['variantPreview'];
        if (variant) showPreview(trigger, variant);
      };

      const onLeave = () => {
        if (activeTrigger && table.contains(activeTrigger)) hidePreview();
      };

      const onHide = () => {
        if (activeTrigger && table.contains(activeTrigger)) hidePreview();
      };

      table.addEventListener('mouseover', onOver);
      table.addEventListener('mouseleave', onLeave);
      table.addEventListener('pointerdown', onHide);
      window.addEventListener('scroll', onHide, true);
      cleanup = () => {
        table.removeEventListener('mouseover', onOver);
        table.removeEventListener('mouseleave', onLeave);
        table.removeEventListener('pointerdown', onHide);
        window.removeEventListener('scroll', onHide, true);
        if (activeTrigger && table.contains(activeTrigger)) hidePreview();
      };
    },
    destroy() {
      cleanup?.();
      cleanup = undefined;
    },
  };
}
