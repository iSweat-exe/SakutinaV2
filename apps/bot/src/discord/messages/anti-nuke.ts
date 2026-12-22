const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

export const antiNukeMessages = {
  posted: "Anti-nuke",
  reasons: {
    stop: "Anti-nuke : limite dépassée",
    restore: "Anti-nuke : restauration",
  },
  triggers: {
    channels_deleted: "Trop de salons supprimés",
    channels_created: "Trop de salons créés",
    roles_deleted: "Trop de rôles supprimés",
    roles_granted: "Trop de permissions dangereuses données",
    members: "Trop de membres retirés",
    webhooks: "Trop de webhooks créés",
    bots: "Trop de bots ajoutés",
  },
  outcomes: {
    roles_removed: "Ses rôles ont été retirés",
    banned: "Compte banni",
    neutralised: "Permissions de son rôle de bot vidées",
    kicked: "Bot expulsé",
    gone: "Le compte n'était plus sur le serveur",
    failed: "Impossible à arrêter : son rôle est au-dessus du mien",
  },
  alert: {
    title: "Attaque détectée",
    text: (actor: string, server: string) => `${actor} a dépassé une limite de sécurité sur **${server}**.`,
    failed: "Agissez maintenant : retirez-lui ses droits dans les paramètres du serveur, et placez mon rôle au-dessus du sien.",
  },
  fields: {
    limit: "Limite dépassée",
    response: "Réponse",
    restore: "Restauration",
  },
  restoring: "La restauration automatique démarre.",
  manualRestore: "Restauration automatique désactivée : lancez-la depuis le panneau.",
  restored: {
    title: "Serveur restauré",
    text: (channels: number, roles: number, unbanned: number) =>
      `${plural(channels, "salon recréé", "salons recréés")}, ${plural(roles, "rôle recréé", "rôles recréés")}, ${plural(unbanned, "bannissement levé", "bannissements levés")}. Les messages des salons supprimés sont perdus.`,
    failures: (count: number) =>
      `${plural(count, "élément n'a pas pu être remis", "éléments n'ont pas pu être remis")} : vérifiez mes permissions et la position de mon rôle.`,
  },
} as const;
