import type { VNode } from 'snabbdom';

import menuHover from 'lib/menuHover';

import AnalyseCtrl from './ctrl';
import type { AnalyseApi, AnalyseOpts } from './interfaces';
import type * as studyDeps from './study/studyDeps';
import makeView from './view/main';

export default function (
  patch: (oldVnode: VNode | Element | DocumentFragment, vnode: VNode) => VNode,
  deps?: typeof studyDeps,
) {
  return function (opts: AnalyseOpts): AnalyseApi {
    opts.element = document.querySelector('main.analyse') as HTMLElement;

    const view = makeView(deps);
    let vnode: VNode | Element | undefined;
    function redraw() {
      if (!vnode) return;
      if (vnode === opts.element) {
        // Switching from the visual view would destroy the board just adopted by NVUI.
        if (site.blindMode && !ctrl.nvui) return;
        // The first edit must see the restored draft, including its deletions.
        if (!ctrl.study && !ctrl.isEmbed && ctrl.treeView.hidden) return;
        opts.element.replaceChildren();
      }
      vnode = patch(vnode, view(ctrl));
    }
    const ctrl = (site.analysis = new AnalyseCtrl(opts, redraw, deps?.StudyCtrl));
    vnode = opts.element;
    void ctrl.startWorkspace();
    redraw();

    menuHover();

    return {
      socketReceive: ctrl.socket.receive,
      path: () => ctrl.path,
      setChapter(id: string) {
        if (ctrl.study) ctrl.study.setChapter(id);
      },
    };
  };
}
