const reasons: Partial<Record<string, [() => string, string]>> = {
  'perpetual-check': [() => i18n.site.adjudicationPerpetualCheck, '长将已达上限，请变招。'],
  'perpetual-chase': [() => i18n.site.adjudicationPerpetualChase, '长捉已达上限，请变招。'],
  'alternating-check-chase': [
    () => i18n.site.adjudicationAlternatingCheckChase,
    '将捉交替已达上限，请变招。',
  ],
  'forced-variation': [() => i18n.site.adjudicationForcedVariation, '负：禁招后无允许着法。'],
  'no-attacking-material': [() => i18n.site.adjudicationNoAttackingMaterial, '和棋：双方无进攻子力。'],
  'no-capture': [() => i18n.site.adjudicationNoCapture, '和棋：自然限着120步未吃子。'],
  'move-limit': [() => i18n.site.adjudicationMoveLimit, '和棋：总步数达到400步。'],
  repetition: [() => i18n.site.adjudicationRepetition, '和棋：局面重复五次。'],
  'mutual-check': [() => i18n.site.adjudicationMutualCheck, '和棋：双方互相长将。'],
  'mutual-chase': [() => i18n.site.adjudicationMutualChase, '和棋：双方互相长捉。'],
  stalemate: [() => i18n.site.adjudicationStalemate, '困毙，判胜。'],
};

export function adjudicationText(reason?: string | null): string | undefined {
  switch (reason) {
    case 'janggi-points':
      return i18n.site.janggiPoints;
    case 'den-occupied':
      return i18n.site.jungleDenWin;
    case 'jungle-quiet-limit':
      return i18n.site.jungleQuietDraw;
    case 'elimination':
      return i18n.site.banqiElimination;
    case 'immobilization':
      return i18n.site.banqiImmobilization;
    case 'noProgress':
      return i18n.site.banqiQuietDraw;
    case 'threefold-repetition':
      return i18n.site.banqiThreefold;
  }
  const message =
    reason && Object.prototype.hasOwnProperty.call(reasons, reason) ? reasons[reason] : undefined;
  if (!message) return;
  return document.documentElement.lang.startsWith('zh') ? message[1] : message[0]();
}

export function traditionalJungleWin(boardTheme?: string, termination?: string | null): boolean {
  return (
    boardTheme === 'jungle-traditional' &&
    (termination === 'den-occupied' || termination === 'elimination' || termination === 'immobilization')
  );
}

export function richJungleDenEnd(
  boardTheme?: string,
  pieceSet?: string,
  termination?: string | null,
): boolean {
  return boardTheme === 'jungle-bamboo' && pieceSet === 'jungle-portraits' && termination === 'den-occupied';
}

export function isBanqiBoardWin(variant?: string, termination?: string | null): boolean {
  return variant === 'banqi' && (termination === 'elimination' || termination === 'immobilization');
}

// Xiangqi checkmate and stalemate share the mate event, regardless of check.
export function isXiangqiMate(status?: string, termination?: string | null): boolean {
  return termination ? termination === 'checkmate' || termination === 'stalemate' : status === 'mate';
}
