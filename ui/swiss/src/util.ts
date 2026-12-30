import type { Outcome, PairingExt, SwissData } from './interfaces';

export const isOutcome = (s: PairingExt | string): s is Outcome =>
  s === 'absent' || s === 'late' || s === 'bye';

export function entryAction(
  data: Pick<SwissData, 'status' | 'finishing' | 'joinTeam' | 'me' | 'canJoin'>,
  userId?: string,
) {
  if (data.status === 'finished' || data.finishing) return;
  if (!userId) return 'signIn';
  if (data.joinTeam) return 'joinTeam';
  if (data.me && !data.me.absent) return 'withdraw';
  return data.canJoin ? 'join' : undefined;
}
