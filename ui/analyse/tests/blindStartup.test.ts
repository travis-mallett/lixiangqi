import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { h } from 'snabbdom';

let redraw: () => void;
let controller: StubController;

class StubController {
  treeView = { hidden: false };
  socket = { receive() {} };
  nvui = false;

  constructor(_opts: unknown, render: () => void) {
    redraw = render;
    controller = this;
  }

  startWorkspace() {}
}

mock.module(new URL('../src/ctrl.ts', import.meta.url).href, { defaultExport: StubController });
mock.module('lib/menuHover', { defaultExport: () => {} });
mock.module(new URL('../src/view/main.ts', import.meta.url).href, {
  defaultExport: () => (ctrl: StubController) => h(ctrl.nvui ? 'main.nvui' : 'main.visual'),
});

const { default: start } = await import('../src/start');

test('blind analysis waits for the text view before mounting a board', () => {
  const mounted: string[] = [];
  document.body.innerHTML = '<main class="analyse"></main>';
  Object.assign(site, { blindMode: true });
  start((_, vnode) => {
    mounted.push(vnode.sel!);
    return vnode;
  })({} as Parameters<ReturnType<typeof start>>[0]);
  redraw();
  controller.nvui = true;
  redraw();
  assert.deepEqual(mounted, ['main.nvui']);
});
