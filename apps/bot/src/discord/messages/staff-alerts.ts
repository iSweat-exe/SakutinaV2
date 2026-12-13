/** Alertes envoyées en message privé à l'équipe (développeurs du bot). */
export const staffAlertsMessages = {
  footer: "Alerte automatique de l'équipe technique.",
  databaseTitle: "Base de données presque pleine",
  database: (usedMb: number, limitMb: number) =>
    `La base occupe **${usedMb} Mo** sur ${limitMb} Mo disponibles. Au-delà, l'hébergeur la passe en lecture seule : purger des données ou changer d'offre.`,
  errorTitle: "Erreur détectée",
  error: (source: string, name: string, message: string, guildId: string | null, hidden: number) =>
    [
      `Source : **${source}** (${name})`,
      guildId ? `Serveur : \`${guildId}\`` : null,
      `Message : ${message}`,
      hidden > 0 ? `${hidden} autre(s) erreur(s) identiques ou proches ont été regroupées depuis.` : null,
    ]
      .filter(Boolean)
      .join("\n"),
} as const;
