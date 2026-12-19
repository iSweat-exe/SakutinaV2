/** Messages épinglés (sticky), anniversaires, starboard et giveaways. */
export const engagementMessages = {
  sticky: {
    title: "Message épinglé",
    setDescription: "Épingler un message en bas d'un salon (administrateurs)",
    removeDescription: "Retirer le message épinglé d'un salon (administrateurs)",
    channelOption: "Le salon",
    textOption: "Le texte du message (\\n pour un retour à la ligne)",
    setDone: (channel: string) =>
      `Le message est épinglé dans ${channel} : je le repose en bas du salon après chaque nouveau message, au plus une fois toutes les 5 secondes.`,
    removeDone: (channel: string) => `Le message épinglé de ${channel} est retiré.`,
    removeMissing: (channel: string) => `${channel} n'a pas de message épinglé.`,
    limit: (max: number) => `Ce serveur a déjà ${max} messages épinglés : retirez-en un avant d'en ajouter.`,
    empty: "Le texte du message est vide ou dépasse 1 500 caractères.",
    missingPermission: (channel: string) =>
      `Il me manque, dans ${channel}, la permission de voir le salon, d'écrire et de supprimer mes messages.`,
    errorTitle: "Impossible",
    footer: "Message épinglé",
  },
  birthday: {
    title: "Anniversaires",
    setDescription: "Enregistrer votre anniversaire",
    removeDescription: "Effacer votre anniversaire",
    viewDescription: "Voir l'anniversaire d'un membre et les prochains du serveur",
    configDescription: "Régler l'annonce des anniversaires (administrateurs)",
    monthOption: "Le mois (1 à 12)",
    dayOption: "Le jour",
    yearOption: "L'année de naissance (facultatif : sans elle, aucun âge n'est annoncé)",
    memberOption: "Le membre (vous par défaut)",
    channelOption: "Le salon des annonces (vide : éteindre les annonces)",
    roleOption: "Un rôle donné pendant la journée de l'anniversaire (facultatif)",
    setDone: (date: string) =>
      `C'est noté : votre anniversaire est le **${date}**. Il est annoncé dans le salon choisi par le serveur, le jour même (jour UTC). \`/birthday remove\` ou \`/me forget\` l'efface.`,
    invalid: "Cette date n'existe pas (ou l'année est impossible : il faut avoir au moins 13 ans).",
    removeDone: "Votre anniversaire est effacé.",
    removeMissing: "Aucun anniversaire n'était enregistré pour vous sur ce serveur.",
    memberHas: (member: string, date: string) => `L'anniversaire de ${member} est le **${date}**.`,
    memberNone: (member: string) => `${member} n'a pas enregistré d'anniversaire.`,
    upcomingTitle: "Prochains anniversaires",
    upcomingNone: "Personne n'a encore enregistré son anniversaire ici : `/birthday set`.",
    upcomingLine: (member: string, date: string, inDays: number) =>
      `${member} — ${date}${inDays === 0 ? " (aujourd'hui)" : inDays === 1 ? " (demain)" : ` (dans ${inDays} jours)`}`,
    configDone: (channel: string, role: string | null) =>
      `Les anniversaires sont annoncés dans ${channel}${role ? `, avec le rôle ${role} pour la journée` : ""}.`,
    configOff: "Les annonces d'anniversaire sont éteintes sur ce serveur.",
    announceTitle: "Joyeux anniversaire !",
    announce: (member: string, age: number | null) =>
      age !== null && age > 0
        ? `Aujourd'hui, ${member} fête ses **${age} ans**. Souhaitez-lui un bon anniversaire !`
        : `Aujourd'hui, c'est l'anniversaire de ${member}. Souhaitez-lui un bon anniversaire !`,
    missingPermission: (channel: string) => `Il me manque, dans ${channel}, la permission de voir le salon et d'écrire.`,
    roleTooHigh: (role: string) =>
      `Je ne peux pas donner ${role} : il est au-dessus de mon rôle le plus haut, ou géré par une intégration.`,
    months: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    errorTitle: "Impossible",
  },
  starboard: {
    title: "Starboard",
    setDescription: "Choisir le salon, le seuil et l'emoji du starboard (administrateurs)",
    offDescription: "Éteindre le starboard (administrateurs)",
    channelOption: "Le salon où reposter les messages",
    thresholdOption: "Nombre de réactions pour entrer au starboard (3 par défaut)",
    emojiOption: "L'emoji à compter (une étoile par défaut)",
    setDone: (channel: string, threshold: number, emoji: string) =>
      `Les messages qui reçoivent **${threshold}** réactions ${emoji} (hors celle de leur auteur et des bots) sont repostés dans ${channel}.`,
    offDone: "Le starboard est éteint. Les messages déjà reposés restent en place.",
    offAlready: "Le starboard n'était pas ouvert sur ce serveur.",
    invalidEmoji: "Cet emoji n'est pas reconnu : donnez un emoji Unicode ou un emoji personnalisé de ce serveur.",
    invalidThreshold: "Le seuil doit être entre 1 et 50.",
    missingPermission: (channel: string) => `Il me manque, dans ${channel}, la permission de voir le salon et d'écrire.`,
    errorTitle: "Impossible",
    jump: "Voir le message",
    reactions: "Réactions",
    channel: "Salon",
    count: (emoji: string, stars: number) => `${emoji} **${stars}**`,
    footer: "Starboard",
  },
  giveaway: {
    title: "Giveaway",
    startDescription: "Lancer un giveaway (administrateurs)",
    endDescription: "Terminer un giveaway tout de suite et tirer les gagnants (administrateurs)",
    rerollDescription: "Tirer de nouveaux gagnants pour un giveaway terminé (administrateurs)",
    cancelDescription: "Annuler un giveaway sans tirage (administrateurs)",
    prizeOption: "Le lot (texte libre)",
    durationOption: "Durée : 30m, 2h, 1d, 1d12h…",
    winnersOption: "Nombre de gagnants (1 par défaut)",
    coinsOption: "Pièces par gagnant, prélevées sur la réserve du serveur (facultatif)",
    roleOption: "Rôle exigé pour participer (facultatif)",
    giveawayOption: "Le giveaway",
    startDone: (channel: string) => `Le giveaway est lancé dans ${channel}.`,
    enter: "Participer",
    entered: "Vous participez au giveaway. Cliquez de nouveau pour vous retirer.",
    left: "Vous ne participez plus au giveaway.",
    postTitle: "Giveaway",
    postBody: (prize: string, host: string, winners: number, endsAt: string, coins: number | null, role: string | null) =>
      [
        `**${prize}**`,
        `Organisé par ${host} · ${winners} gagnant${winners > 1 ? "s" : ""}`,
        coins !== null ? `Pièces : **${coins}** par gagnant, versées par la réserve du serveur` : null,
        role ? `Réservé aux membres ${role}` : null,
        `Fin ${endsAt}`,
      ]
        .filter((line): line is string => line !== null)
        .join("\n"),
    endedTitle: "Giveaway terminé",
    endedBody: (prize: string, winners: readonly string[], paid: ReadonlyMap<string, number>) =>
      winners.length === 0
        ? `**${prize}**\nPersonne n'a participé : pas de gagnant.`
        : `**${prize}**\nGagnant${winners.length > 1 ? "s" : ""} : ${winners.map((winner) => `<@${winner}>${paid.get(winner) ? ` (+${paid.get(winner)} pièces)` : ""}`).join(", ")}`,
    announce: (winners: readonly string[], prize: string) =>
      `Félicitations ${winners.map((winner) => `<@${winner}>`).join(", ")} : vous avez gagné **${prize}** !`,
    cancelledTitle: "Giveaway annulé",
    cancelledBody: (prize: string) => `**${prize}**\nLe giveaway a été annulé : aucun tirage, aucune pièce versée.`,
    endDone: "Le giveaway est terminé.",
    rerollDone: (winners: readonly string[]) => `Nouveau tirage : ${winners.map((winner) => `<@${winner}>`).join(", ")}.`,
    cancelDone: "Le giveaway est annulé.",
    notFound: "Ce giveaway n'existe pas sur ce serveur.",
    closed: "Ce giveaway est terminé ou annulé.",
    stillOpen: "Ce giveaway est encore en cours : terminez-le d'abord avec `/giveaway end`.",
    noEntrants: "Personne d'autre n'a participé : pas de nouveau tirage possible.",
    coinsReroll: "Ce giveaway a versé des pièces : un nouveau tirage les doublerait, il est refusé.",
    roleRequired: (role: string) => `Ce giveaway est réservé aux membres ${role}.`,
    limit: (max: number) => `Ce serveur a déjà ${max} giveaways en cours : terminez-en un avant d'en lancer un autre.`,
    duration: "La durée doit être entre 1 minute et 30 jours, par exemple `2h` ou `1d12h`.",
    winners: (max: number) => `Il faut entre 1 et ${max} gagnants.`,
    prize: "Le lot est vide ou dépasse 200 caractères.",
    coinsCap: (max: number) =>
      max > 0
        ? `Au plus ${max} pièces par gagnant : les giveaways en cours ne peuvent pas engager plus du quart de la réserve du serveur.`
        : "La réserve du serveur ne permet pas ce giveaway en pièces : les giveaways en cours engagent déjà le quart de la réserve.",
    noOpen: "Aucun giveaway en cours.",
    noEnded: "Aucun giveaway terminé récemment.",
    errorTitle: "Impossible",
    missingPermission: (channel: string) => `Il me manque, dans ${channel}, la permission de voir le salon et d'écrire.`,
    footer: "Giveaway",
  },
} as const;
