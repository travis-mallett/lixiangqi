import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { attributesModule, init } from 'snabbdom';

import type { CevalHandler } from '../src/ceval';

let confirmDeletion = false;
mock.module(new URL('../src/view/dialogs.ts', import.meta.url).href, {
  namedExports: { confirm: async () => confirmDeletion },
});
const { engineSelection } = await import('../src/ceval/view/settings');

test('changing the external engine before deleting targets the selected engine', async () => {
  const engines = ['first', 'second'].map(id => ({ id, name: id }));
  let selected = engines[0];
  const deletions: string[] = [];
  const ctrl = {
    ceval: {
      engines: {
        active: () => selected,
        supporting: () => engines,
        get external() {
          return selected;
        },
        async deleteExternal(id: string) {
          deletions.push(id);
          return true;
        },
      },
      opts: { variant: { key: 'xiangqi' }, redraw() {} },
      selectEngine(id: string) {
        selected = engines.find(engine => engine.id === id)!;
      },
    },
    clearCeval() {},
  } as unknown as CevalHandler;
  const patch = init([attributesModule]);
  const view = patch(document.createElement('div'), engineSelection(ctrl));
  const el = view.elm as HTMLElement;
  const select = el.querySelector('select')!;
  select.value = 'second';
  select.dispatchEvent(new window.Event('change'));
  patch(view, engineSelection(ctrl));
  el.querySelector('button')!.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(deletions, []);

  confirmDeletion = true;
  el.querySelector('button')!.click();
  // Change the selection before the confirmation promise resolves.
  select.value = 'first';
  select.dispatchEvent(new window.Event('change'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(deletions, ['second']);
});
