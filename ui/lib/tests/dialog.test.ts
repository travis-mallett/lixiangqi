import assert from 'node:assert/strict';
import { before, test } from 'node:test';

import { defer } from '../src/async';
import { domDialog } from '../src/view/dialog';

before(() => {
  // JSDOM has no native dialog methods or layout. Supply those platform boundaries.
  Object.assign(globalThis, {
    MutationObserver: window.MutationObserver,
    HTMLInputElement: window.HTMLInputElement,
  });
  window.matchMedia = globalThis.matchMedia;
  site.asset.loadCssPath = async () => {};
  Object.assign(window.HTMLDialogElement.prototype, {
    show(this: HTMLDialogElement) {
      this.open = true;
    },
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement, value?: string) {
      this.returnValue = value ?? '';
      this.open = false;
      this.dispatchEvent(new window.Event('close'));
    },
  });
});

test('a non-modal dialog shows and closes without waiting for a startup signal', async () => {
  const dlg = await domDialog({ htmlText: '<button>OK</button>' });
  const closed = dlg.show();
  assert.equal(dlg.dialog.open, true);
  dlg.close('ok');
  await closed;
  assert.equal(dlg.returnValue, 'ok');
  assert.equal(dlg.dialog.isConnected, false);
});

test('a descendant popover outside the dialog bounds stays interactive; the backdrop still dismisses', async () => {
  const shown = defer<void>();
  const dlg = await domDialog({
    htmlText: '<div popover><button>Other Variants</button></div>',
    modal: true,
    easyClose: 'clickOutside',
    onShow: () => shown.resolve(),
  });
  dlg.dialog.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 300 }) as DOMRect;
  const closed = dlg.show();
  await shown.promise;
  try {
    dlg.view
      .querySelector('button')!
      .dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 400 }));
    assert.equal(dlg.dialog.open, true);
    document.body.dispatchEvent(
      new window.MouseEvent('pointerdown', { bubbles: true, clientX: 400, clientY: 400 }),
    );
    await closed;
    assert.equal(dlg.returnValue, 'cancel');
    assert.equal(dlg.dialog.isConnected, false);
  } finally {
    if (dlg.dialog.isConnected) dlg.close();
  }
});

test('a stacked dialog prevents clickOutside from closing its parent modal underneath', async () => {
  const parentShown = defer<void>();
  const parent = await domDialog({
    htmlText: '<button>Challenge</button>',
    modal: true,
    easyClose: 'clickOutside',
    onShow: () => parentShown.resolve(),
  });
  parent.dialog.getBoundingClientRect = () => ({ left: 200, top: 200, right: 400, bottom: 400 }) as DOMRect;
  const parentClosed = parent.show();
  await parentShown.promise;

  try {
    // Stacked dialog without easyClose: clicking its overhanging close button outside parent's box
    // must close only the child, never the parent.
    const childAShown = defer<void>();
    const childA = await domDialog({
      htmlText: '<button class="choice">Janggi</button>',
      modal: true,
      onShow: () => childAShown.resolve(),
    });
    childA.dialog.getBoundingClientRect = () => ({ left: 50, top: 50, right: 650, bottom: 550 }) as DOMRect;
    const childAClosed = childA.show();
    await childAShown.promise;

    const closeBtn = childA.dialog.querySelector<HTMLButtonElement>('.close-button')!;
    closeBtn.dispatchEvent(
      new window.MouseEvent('pointerdown', { bubbles: true, clientX: 660, clientY: 40 }),
    );
    assert.equal(parent.dialog.open, true);
    assert.equal(childA.dialog.open, true);
    closeBtn.click();
    await childAClosed;
    assert.equal(childA.returnValue, 'cancel');
    assert.equal(parent.dialog.open, true);

    // Stacked dialog with easyClose: clicking outside closes only the child, leaving parent open.
    const childBShown = defer<void>();
    const childB = await domDialog({
      htmlText: '<button class="choice">Manchu+</button>',
      modal: true,
      easyClose: 'clickOutside',
      onShow: () => childBShown.resolve(),
    });
    childB.dialog.getBoundingClientRect = () => ({ left: 50, top: 50, right: 650, bottom: 550 }) as DOMRect;
    const childBClosed = childB.show();
    await childBShown.promise;

    childB.dialog.dispatchEvent(
      new window.MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    await childBClosed;
    assert.equal(childB.returnValue, 'cancel');
    assert.equal(parent.dialog.open, true);

    // Once no child remains on top, clicking outside closes the parent as normal.
    parent.dialog.dispatchEvent(
      new window.MouseEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10 }),
    );
    await parentClosed;
    assert.equal(parent.returnValue, 'cancel');
    assert.equal(parent.dialog.isConnected, false);
  } finally {
    if (parent.dialog.isConnected) parent.close();
  }
});

test('dialog focus and Tab wrapping skip hidden, disabled, negative-tabindex and inert controls', async () => {
  const shown = defer<void>();
  const dlg = await domDialog({
    htmlText: `
      <div hidden><select><option>Flair</option></select></div>
      <input type="hidden">
      <input disabled tabindex="0">
      <button style="visibility:hidden">Unavailable</button>
      <button tabindex="-1">Programmatic</button>
      <select id="chat"><option>Contributors</option></select>
      <button id="save">Save</button>
      <div inert><button>Busy</button></div>
      <input type="hidden">`,
    modal: true,
    noCloseButton: true,
    onShow: () => shown.resolve(),
  });
  // JSDOM does not calculate layout. Only rendered controls have a box.
  for (const el of dlg.view.querySelectorAll('button, select, input'))
    if (!el.closest('[hidden]') && !el.matches('input[type="hidden"]'))
      Object.defineProperty(el, 'getClientRects', { value: () => [new window.DOMRect(0, 0, 60, 20)] });
  const closed = dlg.show();
  await shown.promise;
  const tab = (shiftKey: boolean) =>
    document.activeElement!.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true, bubbles: true }),
    );
  try {
    assert.equal(document.activeElement?.id, 'chat');
    assert.equal(tab(true), false);
    assert.equal(document.activeElement?.id, 'save');
    assert.equal(tab(false), false);
    assert.equal(document.activeElement?.id, 'chat');
  } finally {
    dlg.close();
    await closed;
  }
});
