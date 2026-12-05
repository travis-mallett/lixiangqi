// Coalesce tiny utilities already loaded by `site` on every page into one shared
// chunk instead of ~20 separate 0.1–3 KB HTTP requests across esbuild's split graph.
import { h } from 'snabbdom';

import { randomToken } from './algo';
import { url as assetUrl } from './assetUrl';
import { throttle } from './async';
import { defined } from './common';
import { get as domDataGet } from './data';
import { isIos } from './device';
import { speakable } from './game/speakable';
import { capturedPieces } from './game/view/captures';
import { displayLocale } from './i18n';
import { globalChatId } from './inboxUrl';
import { licon } from './licon';
import { pubsub } from './pubsub';
import { wsSend } from './socket';
import { storage } from './storage';
import { svgIcon } from './svgIcon';
import { initTraffic } from './traffic';
import { usernamePattern } from './username';
import { enter } from './view/controls';
import { domDialog } from './view/dialog';
import { hl } from './view/snabbdom';
import { userComplete } from './view/userComplete';
import { userLink } from './view/userLink';
import { text as xhrText } from './xhr';

export const _siteCore: readonly unknown[] = [
  h,
  randomToken,
  assetUrl,
  throttle,
  defined,
  domDataGet,
  isIos,
  speakable,
  capturedPieces,
  displayLocale,
  globalChatId,
  licon,
  pubsub,
  wsSend,
  storage,
  svgIcon,
  initTraffic,
  usernamePattern,
  enter,
  domDialog,
  hl,
  userComplete,
  userLink,
  xhrText,
];
