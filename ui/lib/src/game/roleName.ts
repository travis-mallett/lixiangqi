export function jieqiRoleName(role: string): string {
  const names: Record<string, string> = {
    general: i18n.site.banqiGeneral,
    chariot: i18n.site.jieqiChariot,
    horse: i18n.site.jieqiHorse,
    elephant: i18n.site.jieqiElephant,
    advisor: i18n.site.jieqiAdvisor,
    cannon: i18n.site.jieqiCannon,
    soldier: i18n.site.jieqiSoldier,
  };
  return names[role] ?? role;
}
