import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AttachmentDraft } from 'lib/attachments';
import { inboxDisplayName, chatPath } from 'lib/inboxUrl';

import { boardFileKind } from '../src/boardContent';

test('the welcome sender keeps its account URL and ordinary group names are preserved', () => {
  const sender = { name: 'lichess' };
  assert.equal(inboxDisplayName(sender), 'LiXiangQi');
  assert.equal(chatPath(sender.name), '/inbox/lichess');
  assert.equal(inboxDisplayName({ ...sender, group: true }), 'lichess');
  assert.equal(inboxDisplayName({ name: 'Alice' }), 'Alice');
});

Object.assign(globalThis, { AbortController: window.AbortController });

for (const enabled of [true, false])
  test('board imports with media uploads ' + (enabled ? 'enabled' : 'disabled'), async t => {
    const requests = t.mock.method(globalThis, 'fetch', async () =>
      Response.json({ enabled, maxBytes: 100, maxCount: 3 }),
    );
    const boards: string[] = [];
    const draft = new AttachmentDraft(
      'msg',
      'other',
      [],
      async file => file,
      undefined,
      () => {},
      file => {
        if (!boardFileKind(file.name)) return false;
        boards.push(file.name);
        return true;
      },
    );
    t.after(() => draft.unmount());
    const root = document.createElement('div');
    await draft.mount(root, null, () => {});
    const [photo, file] = root.querySelectorAll('input');
    assert.equal(photo.previousElementSibling!.hasAttribute('disabled'), !enabled);
    assert.equal(file.accept, enabled ? '' : '.pgn,.fen');
    const choose = (...names: string[]) => {
      Object.defineProperty(file, 'files', {
        configurable: true,
        value: names.map(name => new File(['test'], name)),
      });
      file.dispatchEvent(new window.Event('change'));
    };
    choose('practice.txt', 'practice.PGN', 'study.fen');
    assert.deepEqual(boards, ['practice.PGN', 'study.fen']);
    assert.equal(draft.items.length, 1);
    assert.equal(draft.ready, enabled);
    if (!enabled) {
      assert.equal(await draft.prepare(), false);
      assert.match(root.textContent, /boardFilesOnly/);
    }
    root.querySelector<HTMLButtonElement>('[data-action="remove0"]')!.click();
    assert.equal(draft.ready, true);
    assert.equal(draft.active, false);
    assert.equal(requests.mock.callCount(), 1);
  });
