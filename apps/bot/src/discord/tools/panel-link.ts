/** Adresse du panneau de production : un bot installé n'a pas d'autre moyen de la connaître. */
export const PANEL_URL = "https://panel.sakutina.isweat.xyz";

/** La page du panneau pour ce serveur, et le guide de démarrage public. */
export const panelLinks = (guildId: string) => ({
  server: `${PANEL_URL}/servers/${guildId}`,
  guide: `${PANEL_URL}/docs/getting-started`,
});
