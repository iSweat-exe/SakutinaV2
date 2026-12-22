const duration = (minutes: number) => {
  if (minutes % 1440 === 0) return `${minutes / 1440} j`;
  if (minutes % 60 === 0) return `${minutes / 60} h`;

  return `${minutes} min`;
};

export const automodMessages = {
  reasons: {
    spam: "Spam : messages répétés ou en rafale",
    links: "Lien non autorisé",
    words: "Mot interdit",
    mentions: "Trop de personnes mentionnées d'un coup",
    caps: "Message en majuscules",
    invites: "Invitation vers un autre serveur",
  },
  filterReason: (name: string) => `Filtre « ${name} »`,
  logTitle: "Auto-modération",
  logLine: (member: string, channel: string, reason: string, outcome: string | null) =>
    `${member} dans ${channel} : ${reason}${outcome ? ` · ${outcome}` : ""}`,
  outcomes: {
    warned: () => "averti",
    muted: (minutes: number) => `réduit au silence ${duration(minutes)}`,
    banned: (minutes: number | null) => (minutes === null ? "banni" : `banni ${duration(minutes)}`),
  },
  warned: { title: "Vous avez reçu un avertissement", extra: "Avertissement automatique" },
  muted: { title: "Vous avez été réduit au silence", extra: (minutes: number) => `Durée : ${duration(minutes)} · sanction automatique` },
  banned: {
    title: "Vous avez été banni",
    extra: (minutes: number | null) =>
      `${minutes === null ? "Bannissement définitif" : `Durée : ${duration(minutes)}`} · sanction automatique`,
  },
} as const;
