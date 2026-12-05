import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pubsub } from '../src/pubsub';
import { domDialog } from '../src/view/dialog';

test('a descendant popover outside the dialog bounds stays interactive; the backdrop still dismisses', async () => {
  // JSDOM has no native dialog methods or layout. Supply those platform boundaries.
  Object.assign(globalThis, {
    MutationObserver: window.MutationObserver,
    HTMLInputElement: window.HTMLInputElement,
  });
  window.matchMedia = globalThis.matchMedia;
  site.asset.loadCssPath = async () => {};
  pubsub.complete('polyfill.dialog', element => {
    const dialog = element as HTMLDialogElement;
    dialog.showModal = () => (dialog.open = true);
    dialog.close = value => {
      dialog.returnValue = value ?? '';
      dialog.open = false;
      dialog.dispatchEvent(new window.Event('close'));
    };
  });
  const shown = Promise.withResolvers<void>();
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
  const parentShown = Promise.withResolvers<void>();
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
    const childAShown = Promise.withResolvers<void>();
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
    const childBShown = Promise.withResolvers<void>();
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
