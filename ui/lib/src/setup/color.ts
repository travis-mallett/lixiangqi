import type { Prop } from '@/index';

export type ColorChoice = Color | 'random';

export type ColorProp = Prop<ColorChoice>;

export const colors: readonly ColorChoice[] = ['black', 'random', 'white'];

export function sideLabel(variant: string): string {
  return variant === 'banqi' ? i18n.site.banqiTurnOrder : i18n.site.side;
}

export function sideName(variant: string, color: ColorChoice): string {
  if (color === 'random') return variant === 'banqi' ? i18n.site.random : i18n.site.randomColor;
  if (variant === 'banqi') return color === 'white' ? i18n.site.banqiFirstSeat : i18n.site.banqiSecondSeat;
  if (variant === 'janggi') return color === 'white' ? i18n.site.janggiCho : i18n.site.janggiHan;
  return i18n.site[color];
}

export function banqiInvitation(color: ColorChoice): string {
  if (color === 'random') return i18n.site.banqiRandomSeat;
  return color === 'white' ? i18n.site.banqiYouPlayFirst : i18n.site.banqiYouPlaySecond;
}
