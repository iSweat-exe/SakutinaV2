/** Journal de messages (réglé depuis le panneau) : ce que le bot écrit dans le salon choisi. */
export const messageLogMessages = {
  deletedTitle: "Message supprimé",
  editedTitle: "Message modifié",
  bulkTitle: (count: number) => `${count} message${count > 1 ? "s" : ""} supprimé${count > 1 ? "s" : ""}`,
  author: "Auteur",
  channel: "Salon",
  body: "Contenu",
  before: "Avant",
  after: "Après",
  messageLink: "Voir le message",
  notResent: "Pièces jointes non renvoyées",
  attachments: (count: number) => `${count} pièce${count > 1 ? "s" : ""} jointe${count > 1 ? "s" : ""}`,
  unknownContent: "Contenu indisponible : le message est antérieur au journal, ou a plus de 24 h.",
  noText: "Aucun texte",
  more: (count: number) => `… et ${count} autre${count > 1 ? "s" : ""}`,
  footer: "Journal de messages · le contenu n'est gardé qu'en mémoire, 24 h au plus",
} as const;
