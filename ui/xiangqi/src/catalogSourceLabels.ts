import type { CatalogSource } from './gameCatalog';

export const sourceLabels: Readonly<Record<CatalogSource, string>> = {
  m: i18n.gameCatalog.gameCatalogMasterGames,
  am: i18n.gameCatalog.gameCatalogAncientManuals,
  n: i18n.gameCatalog.gameCatalogOnlineTournaments,
  t: i18n.gameCatalog.gameCatalogTopGames,
  k: i18n.gameCatalog.gameCatalogTopBlitzGames,
  o: i18n.gameCatalog.gameCatalogOtherGames,
  b: i18n.gameCatalog.gameCatalogUnder24Moves,
  u: i18n.gameCatalog.gameCatalogPlayerUploads,
  w: i18n.gameCatalog.gameCatalogUnassignedGames,
  gd: 'GDChess/01xq',
  xqd: 'XQDao',
  ec: 'Elephantchess.io',
};
