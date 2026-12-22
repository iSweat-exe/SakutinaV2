/** Tickets, accueil, panneaux de rôles, sondages et assistant de configuration. */
export const ticketMessages = {
  okTitle: "C'est fait",
  errorTitle: "Impossible",
  panelDescription: "Publier le panneau d'ouverture des tickets dans ce salon (administrateurs)",
  closeDescription: "Fermer ce ticket",
  addDescription: "Ajouter un membre à ce ticket",
  removeDescription: "Retirer un membre de ce ticket",
  memberOption: "Le membre",
  openButton: "Ouvrir un ticket",
  closeButton: "Fermer le ticket",
  offTitle: "Tickets fermés",
  off: "Les tickets ne sont pas ouverts sur ce serveur. Un administrateur peut les activer depuis le panneau.",
  noSupportRole: "Aucun rôle de support n'est choisi : l'équipe ne verrait pas les tickets. Choisissez-en un dans le panneau.",
  panelPosted: "Panneau publié dans ce salon.",
  panelFailed: "Je ne peux pas écrire ici.",
  limitTitle: "Trop de tickets ouverts",
  limit: (max: number) =>
    `Vous avez déjà ${max} ticket${max > 1 ? "s" : ""} ouvert${max > 1 ? "s" : ""}. Fermez-en un avant d'en ouvrir un autre.`,
  createFailedTitle: "Ticket impossible",
  createFailed: "Je n'ai pas pu créer le salon. Vérifiez que je peux gérer les salons et que la catégorie existe encore.",
  opened: (channel: string) => `Votre ticket est ouvert : ${channel}`,
  welcomeTitle: (number: number) => `Ticket n°${number}`,
  welcome: (member: string, support: string) =>
    `${member}, décrivez votre demande ici. ${support} vous répondra. Fermez le ticket avec le bouton ci-dessous quand c'est réglé.`,
  notTicketTitle: "Pas un ticket",
  notTicket: "Cette commande ne s'utilise que dans un salon de ticket.",
  forbiddenTitle: "Action réservée",
  forbidden: "Seuls le créateur du ticket et l'équipe de support peuvent fermer un ticket.",
  closing: "Ticket fermé. Le salon sera supprimé dans quelques secondes.",
  closedTitle: "Ticket fermé",
  closedLog: (number: number, by: string, opener: string) => `Ticket n°${number} de ${opener} fermé par ${by}.`,
  added: (member: string) => `${member} a été ajouté au ticket.`,
  removed: (member: string) => `${member} a été retiré du ticket.`,
  supportOnly: "Seule l'équipe de support gère les membres d'un ticket.",
  openedLog: (number: number, opener: string, channel: string) => `Ticket n°${number} ouvert par ${opener} : ${channel}`,
} as const;

export const onboardingMessages = {
  farewellTitle: "Au revoir",
  welcomeTitle: "Bienvenue",
} as const;

const PICK_HINTS = {
  reaction: {
    toggle: "Réagissez pour prendre un rôle, retirez votre réaction pour le rendre.",
    add: "Réagissez pour prendre un rôle. Il ne se retire pas ici.",
    remove: "Réagissez pour rendre un rôle.",
    single: "Un seul rôle à la fois : réagir pour l'un retire l'autre.",
  },
  button: {
    toggle: "Cliquez sur un bouton pour prendre ou rendre un rôle.",
    add: "Cliquez sur un bouton pour prendre un rôle. Il ne se retire pas ici.",
    remove: "Cliquez sur un bouton pour rendre un rôle.",
    single: "Un seul rôle à la fois : en choisir un retire l'autre.",
  },
  select: {
    toggle: "Choisissez dans la liste : un rôle que vous avez déjà est rendu.",
    add: "Choisissez dans la liste les rôles à prendre. Ils ne se retirent pas ici.",
    remove: "Choisissez dans la liste les rôles à rendre.",
    single: "Un seul rôle à la fois : en choisir un retire l'autre.",
  },
} as const;

export const rolePanelMessages = {
  okTitle: "Rôle mis à jour",
  errorTitle: "Impossible",
  hint: (kind: keyof typeof PICK_HINTS, mode: keyof (typeof PICK_HINTS)["button"]) => PICK_HINTS[kind][mode],
  limitHint: (max: number) => `${max} rôle${max > 1 ? "s" : ""} au plus.`,
  empty: "Aucun rôle pour l'instant.",
  placeholder: "Choisir un rôle",
  lasts: (duration: string) => `pour ${duration}`,
  gained: (role: string) => `Vous avez maintenant le rôle ${role}.`,
  gainedUntil: (role: string, end: string) => `Vous avez le rôle ${role} jusqu'au ${end}.`,
  lost: (role: string) => `Vous n'avez plus le rôle ${role}.`,
  refused: {
    limit: (role: string) => `${role} : vous avez atteint le nombre de rôles permis par ce menu.`,
    already: (role: string) => `Vous avez déjà le rôle ${role}.`,
    not_held: (role: string) => `Vous n'avez pas le rôle ${role}.`,
    unsafe: (role: string) => `Le rôle ${role} n'est plus proposé.`,
  },
  failedRole: (role: string) => `Je n'ai pas pu changer le rôle ${role} : il est peut-être au-dessus du mien.`,
  unknownTitle: "Panneau introuvable",
  unknown: "Ce panneau n'existe plus.",
  failedTitle: "Rôle impossible",
  failed: "Je n'ai pas pu changer votre rôle : il est peut-être au-dessus du mien.",
} as const;

export const pollMessages = {
  description: "Lancer un sondage avec les votes de Discord",
  questionOption: "La question posée",
  optionOption: (index: number) => `Réponse n°${index}`,
  hoursOption: "Durée du sondage en heures (1 à 168, 24 par défaut)",
  multipleOption: "Autoriser plusieurs réponses",
  failedTitle: "Sondage impossible",
  failed: "Je ne peux pas publier de sondage ici. Vérifiez mes permissions dans ce salon.",
  duplicate: "Deux réponses sont identiques.",
  posted: "Sondage publié.",
} as const;

export const configMessages = {
  description: "Ouvrir le panneau pour configurer le bot sur ce serveur (administrateurs)",
  title: "Configurer Sakutina",
  body: (server: string) =>
    `Tout se règle dans le panneau web, sans commande : accueil, tickets, auto-modération, économie, quêtes, messages personnalisés et le reste.\n\nConnectez-vous avec Discord, choisissez **${server}**, puis suivez les pages une à une. Le guide de démarrage explique ce que fait chaque module en quelques lignes.`,
  panelButton: "Ouvrir le panneau",
  docsButton: "Guide de démarrage",
  forbidden: "Seuls les administrateurs peuvent configurer le bot.",
} as const;
