import debounce from 'debounce-promise';

import { json as xhrJson, form, textRaw } from 'lib/xhr';

import type { NowPlaying, KingdomsPlaying, KingdomOffer, Pool, Seek } from './interfaces';

export const seeks: () => Promise<Seek[]> = debounce(() => xhrJson('/lobby/seeks'), 3000, { leading: true });

export const kingdomOffers = () => xhrJson<KingdomOffer[]>('/api/three-kingdoms/offers');
export const seekPreview = (id: string) =>
  xhrJson<{ existing: NowPlaying | null }>(`/lobby/seek/${id}/preview`);
export const kingdomOfferPreview = (id: string) =>
  xhrJson<{ existing: KingdomsPlaying | null }>(`/lobby/kingdom-offer/${id}/preview`);
export const joinKingdomOffer = (id: string) =>
  xhrJson<KingdomOffer>(`/api/three-kingdoms/offers/${id}/join`, { method: 'POST' });

export const cancelKingdomOffer = (id: string) =>
  xhrJson<KingdomOffer>(`/api/three-kingdoms/challenge/${id}/decline`, { method: 'POST' });

type NowPlayingRes = {
  nowPlaying: NowPlaying[];
  kingdomsPlaying: KingdomsPlaying[];
  nbNowPlaying: number;
  nbMyTurn: number;
};

export const nowPlaying = () => xhrJson<NowPlayingRes>('/account/now-playing');

const ratedOfferPath = (requestId: string) => `/setup/rated-hook/${site.sri}/${requestId}`;

export const createRatedOffer = (pool: Pool, requestId: string) =>
  xhrJson<{ hook: { id: string } }>(ratedOfferPath(requestId) + '?poolId=' + encodeURIComponent(pool.id), {
    method: 'POST',
  });

export const cancelRatedOffer = (requestId: string) => {
  // keepalive survives navigation; the server remembers cancellations that arrive before creation.
  void textRaw(ratedOfferPath(requestId), { method: 'POST', keepalive: true }).catch(() => {});
};

export const anonPoolSeek = (pool: Pool) =>
  xhrJson('/setup/hook/' + site.sri, {
    method: 'POST',
    body: form({
      variant: 1,
      timeMode: 1,
      time: pool.lim,
      increment: pool.inc,
      'moveTime.seconds': pool.moveTime?.seconds,
      'moveTime.firstMoves': pool.moveTime?.first?.moves,
      'moveTime.firstSeconds': pool.moveTime?.first?.seconds,
      days: 1,
      color: 'random',
    }),
  });
