import { aborted, finished, isPlayerTurn } from 'lib/game';

import type RoundController from './ctrl';

const initialTitle = document.title;

const favicon = document.querySelector<HTMLLinkElement>('#favicon');
const normalIcon = favicon?.href;

let tickerTimer: Timeout | undefined;
function resetTicker() {
  if (tickerTimer) clearTimeout(tickerTimer);
  tickerTimer = undefined;
  if (favicon && normalIcon && favicon.href !== normalIcon) favicon.href = normalIcon;
}

function startTicker() {
  if (!favicon || !normalIcon || tickerTimer) return;
  const turnIcon = site.asset.url('logo/favicon-turn.png');
  const tick = () => {
    if (document.hasFocus()) return resetTicker();
    favicon.href = favicon.href === normalIcon ? turnIcon : normalIcon;
    tickerTimer = setTimeout(tick, 1000);
  };
  tickerTimer = setTimeout(tick, 200);
}

export const init = (): void => window.addEventListener('focus', resetTicker);

export function set(ctrl: RoundController): void {
  if (ctrl.data.player.spectator) return;
  let text = '';
  if (aborted(ctrl.data) || finished(ctrl.data)) {
    text = i18n.site.gameOver;
    resetTicker();
  } else if (isPlayerTurn(ctrl.data)) {
    text = ctrl.data.janggiSetup ? i18n.site.janggiFormation : i18n.site.yourTurn;
    if (!document.hasFocus()) startTicker();
  } else {
    text = i18n.site.waitingForOpponent;
    resetTicker();
  }
  document.title = `${text} - ${initialTitle}`;
}
