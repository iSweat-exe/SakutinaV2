export const generalMessages = {
  memberOption: "Membre concerné (vous par défaut)",
  ping: {
    description: "Mesurer la latence du bot",
    title: "Pong !",
    api: "API Discord",
    websocket: "WebSocket",
    unavailable: "indisponible",
  },
  userInfo: {
    description: "Afficher les informations publiques d'un membre",
    selfTitle: "Informations du compte",
    id: "Identifiant",
    created: "Compte créé",
    joined: "Arrivée sur le serveur",
    roles: "Rôles",
    noRoles: "Aucun",
    bot: "Compte de bot",
  },
  serverInfo: {
    description: "Afficher les informations du serveur",
    owner: "Propriétaire",
    members: "Membres",
    channels: "Salons",
    roles: "Rôles",
    boosts: "Boosts",
    boostValue: (count: number, tier: number) => `${count} (niveau ${tier})`,
    created: "Création",
  },
  avatar: {
    description: "Afficher l'avatar d'un membre en grand",
    title: (name: string) => `Avatar de ${name}`,
    self: "Votre avatar",
    account: "Avatar du compte",
    server: "Avatar sur ce serveur",
  },
  treasury: {
    description: "Voir la réserve du serveur, le casino et le jackpot",
    title: "Réserve du serveur",
    poolsLine: (casino: string, jackpot: string) => `Casino ${casino} · jackpot ${jackpot}`,
    salaryLine: (permille: number) =>
      permille > 0
        ? `Budget des salaires : ${(permille / 10).toLocaleString("fr-FR")} % de la réserve par jour, partagé entre les actifs`
        : "Pas de salaires : le budget est à zéro",
    wealthLine: (active: number, idle: number) =>
      active > 0 || idle > 0
        ? `Impôt sur la fortune, chaque dimanche : ${(active / 10).toLocaleString("fr-FR")} % (inactifs ${(idle / 10).toLocaleString("fr-FR")} %), au-delà du seuil`
        : "Pas d'impôt sur la fortune",
    taxLine: (percent: number) => (percent > 0 ? `Taxe sur les paiements : ${percent} %` : "Aucune taxe sur les paiements"),
    interestLine: (permille: number) =>
      permille > 0
        ? `Intérêt de la banque : ${(permille / 10).toLocaleString("fr-FR")} % par jour, payé par le trésor`
        : "Pas d'intérêt sur la banque",
    footer:
      "Circuit fermé : aucune pièce n'est créée. La réserve paie les salaires et les intérêts, et reçoit les taxes, l'impôt et une part du bénéfice du casino.",
  },
} as const;
