/** Compteur d'invitations : qui a fait venir qui. */
export const invitesMessages = {
  showDescription: "Voir combien de membres une personne a fait venir",
  topDescription: "Les membres qui ont fait venir le plus de monde",
  memberOption: "Le membre (vous par défaut)",
  title: "Invitations",
  topTitle: "Classement des invitations",
  summary: (who: string, joined: number, present: number, left: number) =>
    `${who} a fait venir **${joined}** membre${joined > 1 ? "s" : ""} : **${present}** toujours là, **${left}** reparti${left > 1 ? "s" : ""}.`,
  none: (who: string) => `${who} n'a encore fait venir personne avec une invitation.`,
  present: "Toujours là",
  left: "Repartis",
  total: "Au total",
  topEmpty: "Aucune invitation n'a encore été comptée sur ce serveur. Elles le sont à partir de la prochaine arrivée.",
  topLine: (rank: number, who: string, present: number, joined: number, left: number) =>
    `**${rank}.** ${who} · **${present}** présent${present > 1 ? "s" : ""} (${joined} au total, ${left} reparti${left > 1 ? "s" : ""})`,
  invitedBy: "Invité par",
  recent: "Derniers invités",
  recentLine: (who: string, present: boolean) => `${who} · ${present ? "toujours là" : "reparti"}`,
  unknownInviter: "Inconnu (invitation non identifiée)",
  footer:
    "Une invitation compte une fois par membre, même s'il revient. Il faut que j'aie la permission de voir les invitations du serveur.",
} as const;
