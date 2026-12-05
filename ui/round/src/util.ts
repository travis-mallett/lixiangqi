import { moveDestinations } from '@lixiangqi/board';

import type { RecordedClockPlayback } from 'lib/game/replay/recordedClockPlayback';
import { game as gameRoute } from 'lib/game/router';
import { formatMoveNotation, type XiangqiNotationStyle } from 'lib/notation';

import type { EncodedDests, Expiration, RoundData, Step } from './interfaces';

export const analysisUrl = (d: RoundData, ply: number): string =>
  gameRoute(d, d.game.variant.key === 'racingKings' ? 'white' : d.player.color) + '/analysis#' + ply;

export const canToggleRecordedClockPlayback = (d: RoundData, playback?: RecordedClockPlayback): boolean =>
  !!playback && playback.timeline.delays.length > 0 && !!d.tv && d.player.spectator === true;

export function parsePossibleMoves(dests?: EncodedDests): ReadonlyMap<string, readonly string[]> {
  if (!dests) return new Map();
  return moveDestinations(
    Object.entries(dests).flatMap(([orig, destinations]) => destinations.map(dest => orig + dest)),
  );
}

export const firstPly = (d: RoundData): number => d.steps[0].ply;

export const lastPly = (d: RoundData): number => lastStep(d).ply;

export const lastStep = (d: RoundData): Step => d.steps[d.steps.length - 1];

export const plyStep = (d: RoundData, ply: number): Step => d.steps[ply - firstPly(d)];

export const roundMoveNotation = (
  step: Pick<Step, 'san' | 'sanZh' | 'reveal'>,
  style: XiangqiNotationStyle,
): string => formatMoveNotation(step.san, step.sanZh, style, step.reveal);

export const upgradeServerData = (d: RoundData): void => {
  if (d.correspondence) d.correspondence.showBar = d.pref.clockBar;

  d.pref.showCaptured = false;
  d.steps.forEach(step => {
    step.san = roundMoveNotation(step, d.pref.notationStyle);
  });

  if (d.expiration)
    d.expiration.expiresAt = performance.now() + d.expiration.millisToMove - d.expiration.idleMillis;
};

export const firstMoveMillis = (expiration: Expiration, now: number = performance.now()): number =>
  Math.max(0, expiration.expiresAt - now);
