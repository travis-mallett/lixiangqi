import { isTouchDevice } from 'lib/device';
import { licon, type LiconValue } from 'lib/licon';
import type { TreePath } from 'lib/tree/types';
import { type VNode, onInsert, hl, dataIcon } from 'lib/view';

import { renderAnnotationContextMenu, renderAnnotationContextMenuGlyphs } from '@/annotations/contextMenu';
import type AnalyseCtrl from '@/ctrl';
import { renderVariationNotation } from '@/notationExport';
import { patch, nodeFullName } from '@/view/util';

let dismissMenu: (() => void) | undefined;

export function closeContextMenu(): void {
  dismissMenu?.();
}

export function renderContextMenu(e: MouseEvent, ctrl: AnalyseCtrl, path: TreePath): void {
  let pos = getPosition(e);
  if (pos === null) {
    if (ctrl.contextMenuPath) return;
    pos = { x: 0, y: 0 };
  }

  dismissMenu?.();
  const tree = ctrl.tree;
  const node = tree.nodeAtPath(path);
  const el = document.body.appendChild(document.createElement('div'));
  ctrl.contextMenuPath = path;
  const menu = patch(el, view(ctrl, path, pos)).elm as HTMLElement;
  const close = () => {
    document.removeEventListener('click', onClick);
    ctrl.contextMenuPath = undefined;
    ctrl.pendingCopyPath(null);
    ctrl.pendingDeletionPath(null);
    menu.remove();
    dismissMenu = undefined;
    ctrl.redraw();
  };
  const onClick = (event: MouseEvent) => {
    if (event.button !== 2) close();
  };
  // The chapter or move can change while this detached menu is open.
  menu.addEventListener(
    'click',
    event => {
      if (ctrl.tree === tree && tree.pathExists(path) && tree.nodeAtPath(path) === node) return;
      event.stopPropagation();
      event.preventDefault();
      close();
    },
    true,
  );
  document.addEventListener('click', onClick);
  dismissMenu = close;
}

interface Coords {
  x: number;
  y: number;
}

interface PageOrClientPos {
  pageX?: number;
  pageY?: number;
  clientX?: number;
  clientY?: number;
}

const elementId = 'analyse-cm';

function getPosition(e: MouseEvent | TouchEvent): Coords | null {
  let pos = e as PageOrClientPos;
  if ('touches' in e && e.touches.length > 0) pos = e.touches[0];
  if (pos.pageX || pos.pageY) return { x: pos.pageX!, y: pos.pageY! };
  else if (pos.clientX || pos.clientY)
    return {
      x: pos.clientX! + document.body.scrollLeft + document.documentElement.scrollLeft,
      y: pos.clientY! + document.body.scrollTop + document.documentElement.scrollTop,
    };
  else return null;
}

function positionMenu(menu: HTMLElement, coords: Coords): void {
  const left = window.scrollX + 4,
    top = window.scrollY + 4;
  menu.style.left =
    Math.max(left, Math.min(coords.x, window.scrollX + window.innerWidth - menu.offsetWidth - 4)) + 'px';
  menu.style.top =
    Math.max(top, Math.min(coords.y, window.scrollY + window.innerHeight - menu.offsetHeight - 4)) + 'px';
}

function action(
  icon: LiconValue,
  text: string,
  onClick: () => void,
  onHover?: () => void,
  onLeave?: () => void,
): VNode {
  return hl(
    'a',
    {
      attrs: dataIcon(icon),
      hook: onInsert(elm => {
        elm.addEventListener('click', onClick);
        if (onHover && !isTouchDevice())
          elm.addEventListener('mouseover', () => {
            onHover();
            // If there is a special action for hover, make the menu transparent so that effects
            // on the move list can be fully seen:
            $('#' + elementId).addClass('transparent');
          });
        if (onLeave)
          elm.addEventListener('mouseout', () => {
            onLeave();
            $('#' + elementId).removeClass('transparent');
          });
      }),
    },
    text,
  );
}

function view(ctrl: AnalyseCtrl, path: TreePath, coords: Coords): VNode {
  const { tree, idbTree } = ctrl;
  const node = tree.nodeAtPath(path),
    onMainline = tree.pathIsMainline(path) && !tree.pathIsForcedVariation(path),
    extendedPath = tree.extendPath(path, onMainline);
  let canPromote = !onMainline && !ctrl.notebook;
  for (let iter = tree.lastMainlineNode(path).children[1]; canPromote && iter; iter = iter.children[0]) {
    if (iter === node) canPromote = false;
  }

  return hl(
    'div#' + elementId + '.visible',
    {
      hook: {
        ...onInsert(elm => {
          elm.addEventListener('contextmenu', e => (e.preventDefault(), false));
          positionMenu(elm, coords);
        }),
        postpatch: (_, vnode) => positionMenu(vnode.elm as HTMLElement, coords),
      },
    },
    [
      hl('p.title', nodeFullName(node)),
      ctrl.notebook?.conditional(path) &&
        action(licon.X, i18n.site.removeConditionalLine, () => {
          void ctrl.notebook!.removeLine(path);
        }),
      ctrl.notebook &&
        ctrl.notebook.candidate(path).length > 0 &&
        action(
          licon.Checkmark,
          i18n.site.makeConditionalLine,
          () => {
            void ctrl.notebook!.commitLine(path);
          },
          () => ctrl.pendingCopyPath(path),
          () => ctrl.pendingCopyPath(null),
        ),
      canPromote && action(licon.UpTriangle, i18n.site.promoteVariation, () => ctrl.promote(path, false)),
      !ctrl.notebook &&
        !onMainline &&
        action(licon.Checkmark, i18n.site.makeMainLine, () => ctrl.promote(path, true)),
      path && renderAnnotationContextMenu(ctrl, path, node),

      path &&
        !ctrl.notebook?.protected(path) &&
        onMainline &&
        action(licon.InternalArrow, i18n.site.forceVariation, () => ctrl.forceVariation(path, true)),

      idbTree.someCollapsedOf(false) &&
        action(licon.MinusButton, i18n.site.analysisCollapseAll, () => idbTree.setCollapsedFrom('', true)),
      idbTree.someCollapsedOf(true) &&
        action(licon.PlusButton, i18n.site.analysisExpandAll, () => idbTree.setCollapsedFrom('', false)),

      action(
        licon.Clipboard,
        onMainline ? i18n.site.copyMainLinePgn : i18n.site.copyVariationPgn,
        () => navigator.clipboard.writeText(renderVariationNotation(ctrl.tree.getNodeList(extendedPath))),
        () => ctrl.pendingCopyPath(extendedPath),
        () => ctrl.pendingCopyPath(null),
      ),

      path &&
        !ctrl.notebook?.protected(path) &&
        action(
          licon.Trash,
          i18n.site.deleteFromHere,
          () => ctrl.deleteNode(path),
          () => ctrl.pendingDeletionPath(path),
          () => ctrl.pendingDeletionPath(null),
        ),

      path && renderAnnotationContextMenuGlyphs(ctrl, path, node),
    ],
  );
}
