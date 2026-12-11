/** `/nsfw` : images pour adultes, réservées aux salons soumis à une limite d'âge d'un serveur qui a ouvert le module. */
export const nsfwMessages = {
  descriptions: {
    neko: "Une image neko NSFW (salons soumis à une limite d'âge uniquement)",
    waifu: "Une image waifu NSFW (salons soumis à une limite d'âge uniquement)",
  },
  title: { neko: "Neko", waifu: "Waifu" },
  footer: (source: string) => `Contenu pour adultes · source : ${source}`,
  offTitle: "Module désactivé",
  off: "Les images NSFW ne sont pas activées sur ce serveur. Un administrateur peut les ouvrir depuis le panneau, page Modules.",
  channelTitle: "Salon non adapté",
  channel:
    "Cette commande ne marche que dans un salon soumis à une limite d'âge. Dans les réglages du salon, activez « Salon soumis à une limite d'âge ».",
  unavailableTitle: "Aucune image",
  unavailable: "Aucune source d'images n'a répondu. Réessayez dans un instant.",
} as const;
