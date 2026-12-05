/** Fairy-Stockfish receives ordinary FEN; UCI_Variant supplies the game identity. */
export function fairyEngineFen(fen: string): string {
  const fields = fen.trim().split(/\s+/);
  if (fields[2] === 'm' || fields[2] === 'janggi') fields[2] = '-';
  return fields.join(' ');
}
