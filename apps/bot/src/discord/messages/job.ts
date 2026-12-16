/** `/job` : les métiers interactifs (ferme, pêche…). Les noms de ressources et de métiers sont indexés par identifiant du catalogue. */
export const jobMessages = {
  professionOption: "Le métier",
  itemOption: "La ressource à vendre",
  quantityOption: "Combien (tout le stock si vous ne précisez rien)",

  professions: {
    farming: {
      name: "Ferme",
      tagline: "Achetez des graines, plantez, attendez que ça pousse, récoltez et revendez au marché.",
    },
    fishing: {
      name: "Pêche",
      tagline: "Lancez votre ligne, remontez-la au bon moment, revendez vos prises.",
    },
  } as Readonly<Record<string, Readonly<{ name: string; tagline: string }>>>,

  items: {
    seed_wheat: "Graines de blé",
    seed_barley: "Graines d'orge",
    seed_corn: "Graines de maïs",
    seed_potato: "Plants de pomme de terre",
    seed_pumpkin: "Graines de citrouille",
    wheat: "Blé",
    barley: "Orge",
    corn: "Maïs",
    potato: "Pomme de terre",
    pumpkin: "Citrouille",
    bait: "Appât",
    carp: "Carpe",
    roach: "Gardon",
    perch: "Perche",
    trout: "Truite",
    pike: "Brochet",
    salmon: "Saumon",
    sturgeon: "Esturgeon",
    tuna: "Thon rouge",
    koi: "Carpe koï dorée",
  } as Readonly<Record<string, string>>,

  rarities: {
    common: "Commun",
    uncommon: "Peu commun",
    rare: "Rare",
    epic: "Épique",
    legendary: "Légendaire",
  },

  list: {
    description: "Voir les métiers, leur niveau et leur prix d'accès",
    title: "Métiers",
    intro:
      "Chaque métier s'achète une fois. Vous jouez pour récolter des ressources, puis vous les revendez au marché du serveur : le prix baisse quand tout le monde vend la même chose.",
    unlocked: (level: number, xp: number) => `Débloqué · niveau **${level}** (${xp} XP)`,
    locked: (price: string) => `Accès **${price}** · \`/job choose\``,
  },

  choose: {
    description: "Débloquer un métier (accès payant, une seule fois)",
    title: "Débloquer un métier",
    confirm: (name: string, price: string) => `Débloquer **${name}** pour **${price}** ? L'accès est définitif et payé une seule fois.`,
    confirmButton: (price: string) => `Débloquer (${price})`,
    cancelButton: "Annuler",
    done: (name: string, price: string, wallet: string) => `**${name}** est débloqué pour ${price}.\nPortefeuille ${wallet}`,
    doneHint: "Lancez `/job play` pour commencer.",
    already: (name: string) => `**${name}** est déjà débloqué : \`/job play\` pour y jouer.`,
    cancelled: "Rien n'a été débloqué.",
  },

  play: {
    description: "Jouer à un métier : ferme, pêche…",
    title: "Jouer",
    pick: "Plusieurs métiers sont débloqués : choisissez celui auquel jouer.",
    none: "Aucun métier débloqué. Voyez `/job list`, puis `/job choose`.",
    notUnlocked: (name: string) => `**${name}** n'est pas débloqué : \`/job choose\`.`,
    open: (name: string) => `Jouer : ${name}`,
  },

  inventory: {
    description: "Voir vos ressources de métier et leur valeur",
    title: "Ressources des métiers",
    empty: "Rien en stock. Débloquez un métier avec `/job choose` et jouez avec `/job play`.",
    line: (name: string, quantity: number, rarity: string) => `**${name}** ×${quantity} · ${rarity}`,
    value: (name: string, quantity: number, rarity: string, value: string) => `**${name}** ×${quantity} · ${rarity} · vaut ${value}`,
    total: (value: string) => `Valeur de revente actuelle : **${value}**`,
    sellAll: "Tout vendre",
    inputs: "Intrants",
    products: "Produits à vendre",
  },

  market: {
    description: "Voir les prix du marché du serveur (offre et demande)",
    title: "Marché des métiers",
    intro:
      "Le prix suit l'offre et la demande de ce serveur : il baisse quand beaucoup de membres vendent la même ressource, et remonte avec le temps. Il reste entre 50 % et 150 % du prix de base.",
    line: (name: string, price: string, percent: number, base: string) => `**${name}** · ${price} (${percent} % de ${base})`,
  },

  sell: {
    description: "Vendre vos récoltes et vos prises au marché du serveur",
    title: "Vente",
    done: (name: string, quantity: number, total: string, wallet: string) =>
      `**${name}** ×${quantity} vendu pour **${total}**\nPortefeuille ${wallet}`,
    range: (first: string, last: string) => `Prix de la première unité ${first}, de la dernière ${last} : vendre fait baisser le prix.`,
    partial: (sold: number, requested: number) =>
      `Seules ${sold} unité${sold > 1 ? "s" : ""} sur ${requested} ont été vendues : la réserve du serveur ne peut pas payer plus d'un coup.`,
    sellAllDone: (total: string, wallet: string) => `Tout vendu pour **${total}**\nPortefeuille ${wallet}`,
    nothing: "Aucune ressource à vendre.",
  },

  farm: {
    title: "Ferme",
    level: (level: number, xp: number) => `Niveau **${level}** (${xp} XP)`,
    plots: "Parcelles",
    empty: (slot: number) => `Parcelle ${slot} · libre`,
    growing: (slot: number, crop: string, when: string) => `Parcelle ${slot} · **${crop}** pousse, prêt ${when}`,
    ready: (slot: number, crop: string, when: string) => `Parcelle ${slot} · **${crop}** prêt à récolter (fane ${when})`,
    withered: (slot: number, crop: string) => `Parcelle ${slot} · **${crop}** a fané : à vider`,
    seeds: "Graines en stock",
    noSeeds: "Aucune graine : achetez-en avec le menu ci-dessous.",
    harvest: "Récolter",
    refresh: "Actualiser",
    plantPlaceholder: "Planter une graine sur les parcelles libres",
    plantOption: (name: string, owned: number) => `${name} (${owned} en stock)`,
    buyPlaceholder: "Acheter des graines",
    buyOption: (name: string, quantity: number, cost: string) => `${quantity} × ${name} · ${cost}`,
    buyDescription: (minutes: string, yieldText: string, sell: string) =>
      `Pousse en ${minutes} · ${yieldText} · revente ~${sell} pièce l'unité`,
    levelNeeded: (level: number) => `niveau ${level}`,
    planted: (crop: string, count: number, when: string) =>
      `${count} parcelle${count > 1 ? "s" : ""} plantée${count > 1 ? "s" : ""} en **${crop}**, prêt ${when}.`,
    bought: (name: string, quantity: number, cost: string, wallet: string) =>
      `${quantity} × ${name} acheté pour ${cost}. Portefeuille ${wallet}`,
    harvested: (list: string) => `Récolte : ${list}.`,
    witheredNote: (count: number) =>
      `${count} parcelle${count > 1 ? "s ont" : " a"} fané et ${count > 1 ? "ont été vidées" : "a été vidée"}.`,
    xp: (xp: number) => `+${xp} XP`,
    levelUp: (level: number) => `Niveau ${level} atteint : de nouvelles parcelles ou cultures sont peut-être ouvertes.`,
    sellHint: "Revendez vos récoltes avec `/job sell` ou `/job inventory`.",
    yieldAbout: (count: number) => `environ ${count} par parcelle`,
  },

  fishing: {
    title: "Pêche",
    openHint: "Lancez la ligne avec le bouton, ou `/job play`.",
    cast: "Lancer la ligne",
    buyBait: (quantity: number, cost: string) => `Acheter ${quantity} appâts (${cost})`,
    status: (level: number, xp: number, bait: number) => `Niveau **${level}** (${xp} XP) · **${bait}** appât${bait > 1 ? "s" : ""}`,
    noBait: "Il vous faut un appât pour lancer la ligne.",
    waitingTitle: (name: string) => `${name} lance sa ligne`,
    waiting: "La ligne est à l'eau. Un poisson peut mordre à tout moment : restez attentif.",
    waitingWarning: "Réagir avant que ça morde fait fuir le poisson et perd l'appât.",
    bitingTitle: (name: string) => `${name} : ça mord !`,
    biting: (seconds: number) =>
      `Cliquez sur la réaction que le bot ajoute sous ce message (ou sur le bouton) dans les ${seconds} secondes pour remonter le poisson.`,
    reelButton: "Remonter",
    caughtTitle: (name: string) => `${name} a ferré un poisson`,
    caught: (fish: string, rarity: string, price: string) => `**${fish}** (${rarity}) · vaut environ ${price} au marché du serveur.`,
    caughtHint: "Revendez-le avec `/job sell`.",
    escapedTitle: (name: string) => `${name} : le poisson s'est échappé`,
    escaped: "Trop tard : le poisson est reparti avec l'appât.",
    earlyTitle: (name: string) => `${name} : trop tôt`,
    early: "Vous avez tiré avant que ça morde : le poisson a fui et l'appât est perdu.",
    fastTitle: (name: string) => `${name} : réaction suspecte`,
    fast: "Cette réaction est arrivée plus vite qu'un humain ne le peut : le poisson n'a pas été remonté.",
    interruptedTitle: "Pêche interrompue",
    interrupted: "Le bot a redémarré ou perdu la ligne : l'appât vous est rendu.",
    boughtBait: (quantity: number, cost: string, wallet: string) => `${quantity} appâts achetés pour ${cost}. Portefeuille ${wallet}`,
    xp: (xp: number) => `+${xp} XP`,
    levelUp: (level: number) => `Niveau ${level} atteint : de plus gros poissons peuvent mordre.`,
    cooldown: (when: string) => `Votre ligne sèche encore : relancez ${when}.`,
    cantEdit: "Impossible de modifier le message de pêche.",
  },

  errors: {
    title: "Impossible",
    unknownProfession: "Ce métier n'existe pas.",
    unknownItem: "Cette ressource n'existe pas ou ne se vend pas.",
    notUnlocked: (name: string) => `Débloquez d'abord **${name}** avec \`/job choose\`.`,
    alreadyUnlocked: (name: string) => `**${name}** est déjà débloqué.`,
    levelRequired: (level: number) => `Il faut le niveau **${level}** de ce métier.`,
    notEnoughItems: (available: number) => (available > 0 ? `Vous n'en avez que **${available}**.` : "Vous n'en avez pas."),
    invalidQuantity: (max: number) => `Choisissez une quantité entre 1 et ${max}.`,
    payoutLimit: (max: string) =>
      `La réserve du serveur ne peut pas payer cette vente d'un coup (plafond ${max}). Vendez moins à la fois ou réessayez plus tard.`,
    noFreePlot: (max: number) => `Toutes vos parcelles (${max}) sont occupées : récoltez d'abord.`,
    noSeeds: "Vous n'avez pas cette graine : achetez-en avec le menu d'achat.",
    nothingReady: "Rien n'est prêt à récolter pour le moment.",
    unknownCrop: "Cette culture n'existe pas.",
    noBait: "Vous n'avez plus d'appât : achetez-en avant de lancer la ligne.",
    castActive: "Votre ligne est déjà à l'eau.",
    cooldown: (when: string) => `Votre ligne sèche encore : relancez ${when}.`,
    notYours: "Cette ligne n'est pas la vôtre.",
  },
} as const;
