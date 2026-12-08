import { mainlineChild } from 'lib/tree/ops';
import { path as treePath } from 'lib/tree/tree';
import { previousBranch, nextBranch } from 'lib/treeView/branchNavigation';

import type AnalyseCtrl from './ctrl';

export default class Navigate {
  constructor(private readonly ctrl: AnalyseCtrl) {}

  next = (): void => {
    if (this.ctrl.retro?.preventGoingToNextMove()) return;
    if (this.ctrl.fork.proceed()) return;
    const child = mainlineChild(this.ctrl.node);
    if (child) this.ctrl.userJumpIfCan(treePath.append(this.ctrl.path, child.id));
  };

  prev = (): void => this.ctrl.userJumpIfCan(treePath.init(this.ctrl.path));

  last = (): void => this.ctrl.userJumpIfCan(treePath.fromNodeList(this.ctrl.mainline));

  first = (): void => this.ctrl.userJump(treePath.root);

  previousBranch = (): void => {
    const ctrl = this.ctrl;
    ctrl.userJumpIfCan(
      previousBranch(
        ctrl.node,
        path => ctrl.tree.parentNode(path),
        n => ctrl.visibleChildren(n),
      ).path,
    );
  };

  nextBranch = (): void => {
    const ctrl = this.ctrl;
    const main = ctrl.tree.pathIsMainline(ctrl.path);
    const target = nextBranch(
      ctrl.node,
      ctrl.visibleChildren()[ctrl.fork.selectedIndex],
      path => ctrl.tree.parentNode(path),
      main,
      () => ctrl.mainline[ctrl.mainline.length - 1],
    );
    if (target) ctrl.userJumpIfCan(target.path);
  };
}
