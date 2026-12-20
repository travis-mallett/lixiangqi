import { MoveTreeView } from 'lib/treeView';
import { hl, type VNode } from 'lib/view';

import type PuzzleCtrl from '../ctrl';

const views = new WeakMap<Node, { render: () => void; destroy: () => void }>();

export function render(ctrl: PuzzleCtrl): VNode {
  const mount = (vnode: VNode) => {
    const view = new MoveTreeView({
      element: vnode.elm as HTMLElement,
      tree: () => ctrl.tree,
      activePath: () => ctrl.path,
      notationLayout: () => 'two-column',
      navigate: path => {
        ctrl.userJump(path);
        ctrl.redraw();
      },
      preset: 'readonly',
      notationStyle: () => ctrl.pref.notationStyle,
      emptyText: '',
    });
    let frame = 0;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => view.scrollToActive());
    };
    const media = window.matchMedia('(max-width: 799px)');
    // The controller rebuilds mainline on navigation, retry and branch merge,
    // including when the path itself stays unchanged.
    let lastLine: PuzzleCtrl['mainline'] | undefined;
    let lastStyle: PuzzleCtrl['pref']['notationStyle'] | undefined;
    let lastMobile: boolean | undefined;
    const render = () => {
      const scroll = ctrl.autoScrollRequested || ctrl.autoScrollNow;
      if (
        lastLine !== ctrl.mainline ||
        lastStyle !== ctrl.pref.notationStyle ||
        lastMobile !== media.matches
      ) {
        view.render({ scrollToActive: false });
        lastLine = ctrl.mainline;
        lastStyle = ctrl.pref.notationStyle;
        lastMobile = media.matches;
      }
      ctrl.autoScrollRequested = ctrl.autoScrollNow = false;
      if (scroll) reveal();
    };
    // Initial board/engine layout can settle after the tree's insert hook.
    const observer = new ResizeObserver(reveal);
    observer.observe(vnode.elm as HTMLElement);
    const resize = () => {
      render();
      reveal();
    };
    media.addEventListener('change', resize);
    views.set(vnode.elm!, {
      render,
      destroy: () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        media.removeEventListener('change', resize);
        view.closeMenu();
      },
    });
    render();
    reveal();
  };
  return hl('div.puzzle__moves.xiangqi-analysis__moves.two-column-notation', {
    hook: {
      insert: mount,
      postpatch: (_, vnode) => views.get(vnode.elm!)?.render(),
      destroy: vnode => views.get(vnode.elm!)?.destroy(),
    },
  });
}
