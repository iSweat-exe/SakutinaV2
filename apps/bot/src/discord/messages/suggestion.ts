/** `/suggestion` : proposer une idée, publiée sans le nom de son auteur dans le salon choisi depuis le panneau. */
export const suggestionMessages = {
  description: "Envoyer une suggestion au serveur, publiée sans votre nom",
  textOption: "Votre idée, en quelques phrases",
  title: "Suggestion",
  postTitle: "Nouvelle suggestion",
  postFooter: "Votez avec les réactions pouce levé ou pouce baissé : un seul vote, et pas pour la sienne.",
  sentTitle: "Suggestion envoyée",
  sent: (channel: string) => `Votre suggestion est publiée dans ${channel}, sans votre nom.`,
  offTitle: "Suggestions fermées",
  off: "Les suggestions ne sont pas ouvertes sur ce serveur.",
  cooldownTitle: "Un peu de patience",
  cooldown: (wait: string) => `Vous pourrez envoyer une autre suggestion dans ${wait}.`,
  unavailableTitle: "Salon indisponible",
  unavailable: (channel: string) => `Je ne peux pas écrire dans ${channel} : prévenez un administrateur, rien n'a été envoyé.`,
} as const;
