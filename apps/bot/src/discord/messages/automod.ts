export const automodMessages = {
  reasons: {
    spam: "Spam : messages répétés ou en rafale",
    links: "Lien non autorisé pour un nouveau membre",
    words: "Mot interdit",
    mentions: "Trop de personnes mentionnées d'un coup",
    caps: "Message en majuscules",
    invites: "Invitation vers un autre serveur",
  },
  logTitle: "Auto-modération",
  logLine: (member: string, channel: string, reason: string, muted: boolean) =>
    `${member} dans ${channel} : ${reason}${muted ? " · réduit au silence" : ""}`,
  dmTitle: "Vous avez été réduit au silence",
  dmExtra: (minutes: number) => `Durée : ${minutes} min · sanction automatique`,
} as const;
