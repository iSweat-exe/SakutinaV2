/** `/counting` : le compteur infini, un salon où les membres comptent 1, 2, 3… sans jamais se tromper. */
export const countingMessages = {
  setDescription: "Choisir le salon du compteur infini (administrateurs)",
  offDescription: "Éteindre le compteur infini (administrateurs)",
  channelOption: "Le salon où l'on compte",
  title: "Compteur infini",
  setDone: (channel: string) =>
    `Le compteur est ouvert dans ${channel}. Le premier message doit être **1** ; tout message qui ne suit pas l'ordre (ou qui n'est pas un nombre) est supprimé.`,
  offDone: "Le compteur est éteint. Le salon redevient un salon ordinaire.",
  offAlready: "Le compteur n'était pas ouvert sur ce serveur.",
  notText: (channel: string) => `${channel} n'est pas un salon textuel où l'on peut écrire.`,
  missingPermission: (channel: string) =>
    `Il me manque, dans ${channel}, la permission de lire l'historique et de gérer les messages : sans elle je ne peux pas supprimer les erreurs.`,
  errorTitle: "Impossible",
} as const;
