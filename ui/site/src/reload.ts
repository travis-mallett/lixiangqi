import { promiseTimeout } from 'lib/async';

let redirectInProgress = false;
let recoverPendingMove: (() => void) | undefined;
let deferredRedirect: (() => void) | undefined;

export const redirect = async (opts: RedirectTo, beep?: boolean) => {
  try {
    if (beep) await promiseTimeout(site.sound.play('genericNotify'), 1000);
  } catch (e) {
    console.warn(e);
  }
  if (recoverPendingMove) {
    const expected = unload.expected;
    unload.expected = false;
    deferredRedirect = () => {
      unload.expected = expected;
      void redirect(opts);
    };
    recoverPendingMove();
    return;
  }
  let url: string;
  if (typeof opts === 'string') url = opts;
  else {
    url = opts.url;
    if (opts.cookie) {
      document.cookie = [
        encodeURIComponent(opts.cookie.name) + '=' + opts.cookie.value,
        '; max-age=' + opts.cookie.maxAge,
        '; path=/',
        '; domain=' + location.hostname,
      ].join('');
    }
  }
  deferredRedirect = undefined;
  redirectInProgress = true;
  location.href = '//' + location.host + '/' + url.replace(/^\//, '');
};

export const unload: Site['unload'] = {
  expected: false,
  protectMove(recover) {
    recoverPendingMove = recover;
    // Submitting a staged move transfers its protection to the outgoing socket
    // move in this same turn. Wait until both operations have completed.
    if (!recover && deferredRedirect)
      queueMicrotask(() => {
        if (recoverPendingMove) return;
        const resume = deferredRedirect;
        deferredRedirect = undefined;
        resume?.();
      });
  },
};

export const reload = (err?: any) => {
  if (err) console.warn(err);
  if (redirectInProgress) return;
  if (recoverPendingMove) {
    unload.expected = false;
    recoverPendingMove();
    return;
  }
  unload.expected = true;
  if (location.hash) location.reload();
  else location.assign(location.href);
};
