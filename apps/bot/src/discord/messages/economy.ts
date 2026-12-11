export const economyMessages = {
  memberOption: "Membre à consulter (vous par défaut)",
  amountOption: "Montant (entier positif)",
  allOption: "Tout le solde disponible",
  fields: { wallet: "Portefeuille", bank: "Banque", total: "Total" },
  balance: {
    description: "Afficher votre solde (ou celui d'un membre)",
    title: "Solde",
    /** Sous le total : où est l'argent. */
    split: (wallet: string, bank: string) => `Portefeuille ${wallet} · Banque ${bank}`,
  },
  work: {
    description: "Travailler pour gagner de l'argent (une fois par heure)",
    title: "Travail terminé",
    reward: (amount: string, wallet: string, next: string) => `**+${amount}** · portefeuille ${wallet}\nProchain travail ${next}`,
  },
  daily: {
    description: "Récupérer votre récompense quotidienne (série de jours consécutifs)",
    title: "Récompense quotidienne",
    reward: (amount: string, days: number, wallet: string, next: string) =>
      `**+${amount}** · série de ${days} jour${days > 1 ? "s" : ""}\nPortefeuille ${wallet} · prochaine récompense ${next}`,
  },
  deposit: {
    description: "Déposer de l'argent du portefeuille vers la banque",
    title: "Dépôt effectué",
    text: (amount: string, wallet: string, bank: string) => `**${amount}** en banque\nPortefeuille ${wallet} · Banque ${bank}`,
  },
  withdraw: {
    description: "Retirer de l'argent de la banque vers le portefeuille",
    title: "Retrait effectué",
    text: (amount: string, wallet: string, bank: string) => `**${amount}** en portefeuille\nPortefeuille ${wallet} · Banque ${bank}`,
  },
  replayed: {
    title: "Déjà traité",
    text: "Opération déjà enregistrée.",
  },
  history: {
    description: "Afficher vos dernières transactions",
    title: "Transactions",
    empty: "Aucune transaction.",
    balances: (wallet: string, bank: string) => `Portefeuille ${wallet} · Banque ${bank}`,
  },
  kinds: {
    earn: "Gain",
    spend: "Dépense",
    deposit: "Dépôt",
    withdraw: "Retrait",
  },
  errors: {
    invalidAmountTitle: "Montant invalide",
    invalidAmount: "Entier positif requis.",
    chooseOneTitle: "Montant manquant",
    chooseOne: "Un montant, ou « tout ».",
    insufficientTitle: "Fonds insuffisants",
    insufficient: (available: string) => `Disponible : **${available}**.`,
    cooldownTitle: "Pas si vite",
    cooldown: (when: string) => `Revenez ${when}.`,
    limitTitle: "Plafond atteint",
    limit: "Plafond de solde dépassé.",
    betLimitsTitle: "Mise refusée",
    betLimits: (min: string, max: string) => `La mise doit être comprise entre **${min}** et **${max}**.`,
    gameClosedTitle: "Jeu fermé",
    gameClosed: (game: string) => `**${game}** est fermé sur ce serveur : les administrateurs l'ont désactivé.`,
    selfTransferTitle: "Destinataire invalide",
    selfTransfer: "Vous ne pouvez pas vous payer vous-même.",
    salaryExhaustedTitle: "Budget épuisé",
    salaryExhausted: "La réserve a versé tout son budget de salaires du jour. Revenez demain (UTC).",
    reserveShortTitle: "Réserve insuffisante",
    reserveShort: (available: string) => `La réserve ne peut pas racheter ces actions maintenant (elle contient **${available}**).`,
    casinoLimitTitle: "Casino trop juste",
    casinoLimit: (max: string) => `Le compte du casino couvre au plus **${max}** de mise sur ce jeu.`,
    casinoClosed: "Le casino a atteint sa perte maximale du jour. Il rouvre demain (UTC).",
    sharesTitle: "Actions indisponibles",
    shares: (count: number) => `Seulement **${count}** action${count > 1 ? "s" : ""} disponible${count > 1 ? "s" : ""}.`,
    marketClosedTitle: "Bourse indisponible",
    marketClosed:
      "Le cours du Nasdaq n'est pas disponible pour le moment (sources injoignables ou cours trop ancien). Réessayez dans quelques minutes : rien n'a été échangé.",
    holdingLimitTitle: "Limite de détention",
    holdingLimit: (max: number) =>
      max > 0
        ? `Vous ne pouvez plus acheter que **${max}** action${max > 1 ? "s" : ""} Nasdaq.`
        : "Vous détenez déjà le maximum d'actions Nasdaq.",
  },
  pay: {
    description: "Envoyer de l'argent de votre portefeuille à un membre",
    memberOption: "Membre qui reçoit",
    title: "Paiement envoyé",
    sent: (recipient: string, amount: string, tax: string | null, wallet: string) =>
      `${recipient} reçoit **${amount}**${tax ? ` (taxe ${tax})` : ""}\nPortefeuille ${wallet}`,
    botTitle: "Destinataire invalide",
    bot: "Un bot ne peut pas recevoir d'argent.",
  },
} as const;
