/** Statut du bot, sous son nom (« Regarde … »). Chaque phrase se lit après « Regarde ». */
export const statusMessages = {
  servers: (servers: number, members: string) =>
    `${servers} ${servers === 1 ? "serveur" : "serveurs"} · ${members} ${members === "1" ? "membre" : "membres"}`,
  tips: [
    "la boutique avec /shop",
    "votre solde avec /economy balance",
    "votre récompense avec /economy daily",
    "votre carte avec /me card",
  ],
  news: "nouveau : la boutique /shop",
} as const;
