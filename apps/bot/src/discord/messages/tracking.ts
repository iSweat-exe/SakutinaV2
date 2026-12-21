export const trackingMessages = {
  daysOption: "Nombre de jours (1 à 30)",
  inactiveDaysOption: "Jours sans activité (1 à 365)",
  memberOption: "Membre concerné (vous par défaut)",

  leaderboard: {
    description: "Afficher un classement du serveur",
    categoryOption: "Classement à afficher",
    title: (category: string) => `Classement · ${category}`,
    scopeDays: (days: number) => `${days} dernier${days > 1 ? "s" : ""} jour${days > 1 ? "s" : ""}`,
    scopeEconomy: "Portefeuille + banque",
    empty: "Aucune donnée pour ce classement.",
    categories: {
      messages: "Messages",
      voice: "Temps vocal",
      reactions: "Réactions données",
      economy: "Richesse",
    },
  },

  stats: {
    description: "Afficher l'activité suivie d'un membre et ses étiquettes",
    title: (days: number) => `Activité · ${days} dernier${days > 1 ? "s" : ""} jour${days > 1 ? "s" : ""}`,
    sections: {
      writing: "Écriture",
      media: "Médias et liens",
      reactions: "Réactions",
      voice: "Vocal",
      server: "Serveur",
      presence: "Présence",
    },
    messages: "Messages",
    characters: "Caractères",
    replies: "Réponses",
    attachments: "Pièces jointes",
    mentions: "Mentions",
    given: "Données",
    received: "Reçues",
    joins: "Arrivées",
    leaves: "Départs",
    invites: "Invitations",
    lastActive: "Dernière activité",
    neverActive: "Aucune observée",
    joined: "Arrivée",
    tags: "Étiquettes",
    noTags: "Aucune pour l'instant.",
    disclaimer: "Indicatif, calculé sur des seuils.",
  },

  tags: {
    new: (measured: number, threshold: number) => `**Nouveau** · ${measured} j (seuil < ${threshold} j)`,
    active: (measured: number, threshold: number) => `**Actif** · ${measured} j (seuil < ${threshold} j)`,
    inactive: (measured: number, threshold: number) => `**Inactif** · ${measured} j (seuil ≥ ${threshold} j)`,
    chatty: (measured: number, threshold: number) => `**Bavard** · ${measured} msg/j (seuil ≥ ${threshold})`,
    "voice-regular": (measured: number, threshold: number) =>
      `**Pilier vocal** · ${Math.round(measured / 3600)} h (seuil ≥ ${Math.round(threshold / 3600)} h)`,
    social: (measured: number, threshold: number) => `**Sociable** · ${measured} interactions (seuil ≥ ${threshold})`,
    "media-sharer": (measured: number, threshold: number) => `**Partageur de médias** · ${measured} pièces (seuil ≥ ${threshold})`,
  },

  inactive: {
    description: "Lister les membres sans activité depuis un certain temps",
    title: (days: number) => `Inactifs depuis ${days} j ou plus`,
    count: (count: number) => `${count} membre${count > 1 ? "s" : ""}`,
    never: "jamais actif",
    empty: "Aucun membre inactif.",
    note: "« jamais actif » : compté depuis la 1re observation.",
  },

  channels: {
    description: "Afficher les salons les plus actifs",
    title: (days: number) => `Salons les plus actifs · ${days} j`,
    messages: "Messages",
    voice: "Vocal",
    empty: "Aucune donnée.",
  },

  serverStats: {
    description: "Afficher les statistiques du serveur sur une période",
    title: (days: number) => `Statistiques du serveur · ${days} j`,
    activeMembers: "Membres actifs",
    busiest: "Heures les plus actives (UTC)",
    hourly: "Messages par heure (UTC)",
  },

  forget: {
    description: "Effacer vos données enregistrées par le bot (activité et économie)",
    needConfirmTitle: "Confirmation requise",
    needConfirm: "Relancez avec `confirm` à **true** pour effacer.",
    doneTitle: "Données effacées",
    done: "Compteurs, salons, relations, rythme, présence, identité, fiche, solde, actions et historique d'économie effacés. Votre argent est retourné à la réserve du serveur.",
    keptTitle: "Conservé",
    kept: "Avertissements de modération, journal d'audit (30 j), preuves de vérification anti-bot (1 an).",
  },
} as const;
