/** Mirror the Standard FEN import boundary for local diagram previews. */
export function externalFen(raw: string): string {
  const fields = raw.replace(/_/g, ' ').trim().split(/\s+/);
  const [board, side = 'w', marker = '-', ep = '-', half = '0', full = '1'] = fields;
  if (
    ![1, 2, 4, 6].includes(fields.length) ||
    marker !== '-' ||
    ep !== '-' ||
    board.split('/').length !== 10 ||
    !/^[rnbheakcp1-9/]+$/i.test(board)
  )
    return fields.join(' ');
  const placement = board.replaceAll('H', 'N').replaceAll('h', 'n').replaceAll('E', 'B').replaceAll('e', 'b');
  const turn = side.toLowerCase();
  return [placement, turn === 'r' ? 'w' : turn, '-', '-', half, full === '0' ? '1' : full].join(' ');
}

/** Legacy Chinese PGNs commonly use GBK. Prefer lossless UTF-8 unless a BOM says otherwise. */
export async function readNotationFile(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be', { fatal: true }).decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030', { fatal: true }).decode(bytes);
  }
}
