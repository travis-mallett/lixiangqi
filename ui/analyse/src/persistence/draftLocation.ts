import { analysisStartFen } from 'lib/game/startFen';

export function positionUrl(variant: string, fen: string): string {
  const base = variant === 'xiangqi' ? '/analysis' : '/analysis/' + variant;
  return fen === analysisStartFen(variant)
    ? base
    : '/analysis/' + variant + '/' + encodeURIComponent(fen).replace(/%20/g, '_').replace(/%2F/g, '/');
}

export function draftUrl(variant: string, fen: string, name: string, orientation = 'red'): string {
  const params = new URLSearchParams({ draft: name });
  if (orientation === 'black') params.set('color', orientation);
  return positionUrl(variant, fen) + '?' + params;
}

export function syntheticDraftId(
  variant: string,
  ruleset: string | undefined,
  fen: string,
  name?: string,
): string {
  const position = ['synthetic', variant, ruleset, fen].join(':');
  return name ? position + ':draft:' + name : position;
}

export function replayDraftId(gameId: string, name?: string): string {
  return name ? 'replay:' + gameId + ':draft:' + name : gameId;
}
