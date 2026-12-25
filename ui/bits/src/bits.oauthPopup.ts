export function initModule(args: {
  platform: string;
  href: string;
  result: string | Record<string, string>;
}): void {
  const message = { platform: args.platform, result: args.result, ok: true };
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage(message, window.location.origin);
  } else if (typeof BroadcastChannel !== 'undefined') {
    // A provider's opener policy can separate the popup from the editor.
    const channel = new BroadcastChannel('streamer-oauth');
    channel.postMessage(message);
    channel.close();
  }
  window.close();
  // A tab opened outside the editor may not be script-closable.
  if (!window.closed) window.location.replace(args.href);
}
