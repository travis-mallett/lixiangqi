import { storage } from 'lib/storage';
import { json as xhrJson, url as xhrUrl, text as xhrText } from 'lib/xhr';

import type { Ctrl, NotifyOpts, NotifyData, Redraw } from './interfaces';

export default function makeCtrl(opts: NotifyOpts, redraw: Redraw): Ctrl {
  let data: NotifyData | undefined,
    initiating = true,
    scrolling = false;

  let pending: AbortController | undefined;
  let socketVersion = 0;

  function cancelPage() {
    pending?.abort();
    pending = undefined;
  }

  function applyPage(d: NotifyData) {
    cancelPage();
    data = d;
    if (opts.updateUnread(data.unread) && !scrolling) attention();
    initiating = false;
    scrolling = false;
    if (opts.isVisible() && data.pager.currentPage === 1) setAllRead();
    else redraw();
  }

  function update(d: NotifyData) {
    socketVersion++;
    applyPage(d);
  }

  function bumpUnread() {
    socketVersion++;
    cancelPage();
    scrolling = false;
    data = undefined; // fetch when the dropdown is opened
    opts.updateUnread('increment');
    if (opts.isVisible()) loadPage(1);
    else attention();
  }

  function attention() {
    const id = data?.pager.currentPageResults.find(n => !n.read)?.content.user?.id;
    const playBell = storage.boolean('playBellSound').getOrDefault(true);
    if ((!site.quietMode || id === 'lichess') && playBell) site.sound.playOnce('newPM');
    opts.pulse();
  }

  async function loadPage(page: number) {
    cancelPage();
    const request = (pending = new AbortController());
    const readVersion = opts.readVersion();
    let snapshot: NotifyData;
    try {
      snapshot = await xhrJson<NotifyData>(xhrUrl('/notify', { page }), { signal: request.signal });
    } catch {
      if (request.signal.aborted) return;
      pending = undefined;
      scrolling = false;
      redraw();
      site.announce({ msg: i18n.site.failedToLoadNotifications });
      return;
    }
    if (request.signal.aborted) return;
    pending = undefined;
    // A bell read can be confirmed after this snapshot was taken. Keep the page,
    // but don't restore its stale unread badge or replay notification sounds.
    if (readVersion !== opts.readVersion()) {
      snapshot.unread = 0;
      for (const note of snapshot.pager.currentPageResults) note.read = true;
    }
    applyPage(snapshot);
  }

  function nextPage() {
    if (!data?.pager.nextPage) return;
    scrolling = true;
    loadPage(data.pager.nextPage);
    redraw();
  }

  function previousPage() {
    if (!data?.pager.previousPage) return;
    scrolling = true;
    loadPage(data.pager.previousPage);
    redraw();
  }

  function onShow() {
    if (!pending && (!data || data.pager.currentPage === 1)) void loadPage(1);
  }

  function setAllRead() {
    if (data?.unread) opts.setNotified();
    if (data) data.unread = 0;
    opts.updateUnread(0);
    redraw();
  }

  const emptyNotifyData = {
    pager: {
      currentPage: 1,
      maxPerPage: 1,
      currentPageResults: [],
      nbResults: 0,
      nbPages: 1,
    },
    unread: 0,
    i18n: {},
  };

  function clear() {
    // A socket event during the POST can come from either side of the deletion.
    const version = socketVersion;
    xhrText('/notify/clear', { method: 'post' }).then(
      () => {
        if (version === socketVersion || data?.pager.nbResults === 0) applyPage(emptyNotifyData);
        else void loadPage(1);
      },
      _ => site.announce({ msg: i18n.site.failedToClearNotifications }),
    );
  }

  return {
    data: () => data,
    initiating: () => initiating,
    scrolling: () => scrolling,
    update,
    bumpUnread,
    nextPage,
    previousPage,
    loadPage,
    onShow,
    clear,
  };
}
