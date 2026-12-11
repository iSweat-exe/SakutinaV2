export const marketMessages = {
  countOption: "Nombre d'actions",
  view: {
    description: "Voir le cours de l'action Casino et vos actions",
    title: "Action Casino",
    price: (price: string) => `## ${price} par action`,
    change: (sign: string, percent: string) => `${sign}${percent} % sur 24 h`,
    noChange: "Pas encore de cours d'il y a 24 h",
    holding: (count: number, value: string) =>
      count > 0 ? `Vous détenez **${count}** action${count > 1 ? "s" : ""}, soit ${value}` : "Vous n'avez pas d'action Casino.",
    fund: (fund: string, jackpot: string) => `Compte du casino ${fund} · jackpot ${jackpot}`,
    float: (count: number, total: number) => `${count} action${count > 1 ? "s" : ""} sur ${total} encore à vendre par le serveur`,
    footer:
      "Le cours est le compte du casino divisé par le nombre d'actions : il monte quand les joueurs perdent, baisse quand ils gagnent. Chaque dimanche, 20 % du bénéfice de la semaine est versé aux actionnaires. 1 % de frais à l'achat et à la vente.",
  },
  buy: {
    description: "Acheter des actions Casino au serveur",
    title: "Actions achetées",
    text: (count: number, cost: string, fee: string, wallet: string) =>
      `**+${count}** action${count > 1 ? "s" : ""} pour ${cost} (frais ${fee})\nPortefeuille ${wallet}`,
  },
  sell: {
    description: "Vendre des actions Casino au serveur",
    title: "Actions vendues",
    text: (count: number, proceeds: string, fee: string, wallet: string) =>
      `**−${count}** action${count > 1 ? "s" : ""} contre ${proceeds} (frais ${fee})\nPortefeuille ${wallet}`,
  },
  /** L'action Nasdaq : un cours réel de la bourse (ETF QQQ), pas celui de l'activité des joueurs. */
  nasdaq: {
    view: {
      description: "Voir le cours de l'action Nasdaq 100 (cours réel) et vos actions",
      title: "Action Nasdaq 100",
      price: (price: string) => `## ${price} par action`,
      change: (sign: string, percent: string) => `${sign}${percent} sur la séance`,
      noChange: "Variation du jour indisponible",
      source: (source: string, when: string) => `Cours lu sur ${source} ${when}`,
      stale: "Ce cours est trop ancien pour échanger : la bourse est indisponible pour l'instant.",
      none: "Aucun cours n'a pu être lu pour l'instant. Réessayez dans quelques minutes.",
      holding: (count: number, max: number, value: string) =>
        count > 0
          ? `Vous détenez **${count}** action${count > 1 ? "s" : ""} sur ${max} au plus, soit ${value}`
          : `Vous n'avez pas d'action Nasdaq (${max} au plus).`,
      footer:
        "Le cours est celui du Nasdaq-100 (ETF QQQ) : 1 pièce vaut 1 dollar. Le serveur est la contrepartie et l'argent passe par la réserve, qui ne paie jamais plus de 2 % de son solde par vente. 1 % de frais à l'achat et à la vente. Un cours de plus de 15 minutes ferme les échanges.",
    },
    buy: {
      description: "Acheter des actions Nasdaq 100 au cours réel",
      title: "Actions Nasdaq achetées",
      text: (count: number, price: string, cost: string, fee: string, wallet: string) =>
        `**+${count}** action${count > 1 ? "s" : ""} à ${price} pour ${cost} (frais ${fee})\nPortefeuille ${wallet}`,
    },
    sell: {
      description: "Vendre des actions Nasdaq 100 au cours réel",
      title: "Actions Nasdaq vendues",
      text: (count: number, price: string, proceeds: string, fee: string, wallet: string) =>
        `**−${count}** action${count > 1 ? "s" : ""} à ${price} contre ${proceeds} (frais ${fee})\nPortefeuille ${wallet}`,
    },
  },
} as const;
