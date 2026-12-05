import { requestIdleCallbackSafe } from 'lib';
import { pubsub } from 'lib/pubsub';
import { initMiniGame, updateMiniGame } from 'lib/view';

interface ThreeKingdomsSeat {
  color: string;
  aiLevel?: number;
  guest?: boolean;
  user?: { name: string };
  place?: number;
}

interface ThreeKingdomsFeedMessage {
  id?: string;
  position?: string;
  seats?: ThreeKingdomsSeat[];
}

function seatLabel(seat: ThreeKingdomsSeat): string {
  const name =
    seat.user?.name ??
    (seat.guest ? i18n.site.anonymous : `${i18n.site.computer}${seat.aiLevel ? ` ${seat.aiLevel}` : ''}`);
  return seat.place === undefined ? name : `${name} · ${i18n.threeKingdoms.place(seat.place)}`;
}

export function renderThreeKingdomsTv(container: HTMLElement, msg: ThreeKingdomsFeedMessage): boolean {
  if (!msg.id || !msg.position || !Array.isArray(msg.seats)) return false;
  const href = `/three-kingdoms/game/${msg.id}`;
  let link = container.querySelector<HTMLAnchorElement>('a');
  let board = container.querySelector<HTMLElement>('[data-three-kingdoms-position]');
  if (!link || !board) {
    link = document.createElement('a');
    const wrapper = document.createElement('div');
    wrapper.className = 'three-kingdoms-tv-board';
    board = document.createElement('div');
    wrapper.append(board);
    for (const seat of msg.seats) {
      const span = document.createElement('span');
      span.className = `three-kingdoms-tv-board__player three-kingdoms-tv-board__player--${seat.color}`;
      wrapper.append(span);
    }
    link.append(wrapper);
    container.replaceChildren(link);
  }
  link.href = href;
  board.dataset.threeKingdomsPosition = msg.position;
  for (const seat of msg.seats) {
    const label = seatLabel(seat);
    const span = container.querySelector<HTMLElement>(`.three-kingdoms-tv-board__player--${seat.color}`);
    if (span) {
      span.textContent = label;
      span.title = label;
    }
  }
  return true;
}

export function initVariantTv(): void {
  const container = document.querySelector<HTMLElement>('.lobby__tv__variant[data-stream-url]');
  if (!container) return;
  const streamUrl = container.dataset.streamUrl!;
  const isThreeKingdoms = streamUrl.startsWith('/tv/threeKingdoms/');
  const findGame = () => container.querySelector<HTMLElement>('.mini-game');

  const hydrateThreeKingdoms = () => {
    void site.asset.loadEsm('threeKingdoms.mini').then(() => pubsub.emit('content-loaded', container));
  };

  const setup = () => {
    if (isThreeKingdoms) {
      if (container.querySelector('[data-three-kingdoms-position]')) hydrateThreeKingdoms();
      return;
    }
    const game = findGame();
    if (!game) return;
    if (game.classList.contains('mini-game--init')) initMiniGame(game);
  };

  setup();

  const connect = () => {
    if (!window.EventSource || !container.isConnected) return;
    const source = new EventSource(streamUrl);
    source.addEventListener('message', e => {
      const msg = JSON.parse(e.data);
      if (isThreeKingdoms) {
        if (renderThreeKingdomsTv(container, msg as ThreeKingdomsFeedMessage)) hydrateThreeKingdoms();
        return;
      }
      if (msg.t === 'featured') {
        container.innerHTML = msg.d.html;
        setup();
      } else if (msg.t === 'fen') {
        const game = findGame();
        if (game) updateMiniGame(game, msg.d);
      }
    });
    window.addEventListener('pagehide', () => source.close(), { once: true });
  };

  const schedule = () => requestIdleCallbackSafe(connect, 1500);
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
}
