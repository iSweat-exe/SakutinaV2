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

export const rolePanelMessages = {
  okTitle: "Rôle mis à jour",
  errorTitle: "Impossible",
  hint: "Cliquez sur un bouton pour prendre ou rendre un rôle.",
  singleHint: "Un seul rôle à la fois : en choisir un retire l'autre.",
  gained: (role: string) => `Vous avez maintenant le rôle ${role}.`,
  lost: (role: string) => `Vous n'avez plus le rôle ${role}.`,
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
  description: "Guide pas à pas pour configurer le bot sur ce serveur (administrateurs)",
  title: "Configuration de Sakutina",
  intro: "Voici l'état de votre serveur. Les réglages détaillés se font dans le panneau web ; ce guide vous dit quoi faire ensuite.",
  panelLink: (url: string) => `Ouvrir le panneau : ${url}`,
  done: "Fait",
  todo: "À faire",
  allDone: "Tout est configuré. Sakutina est prêt.",
  steps: {
    alerts: {
      title: "Salon d'alertes",
      todo: "Choisissez un salon ci-dessous pour recevoir les alertes de sécurité.",
      done: (channel: string) => `Alertes dans ${channel}.`,
    },
    roles: {
      title: "Rôles d'administration",
      todo: "Sans rôle, seuls le propriétaire et les permissions Discord comptent. Ajoutez vos rôles dans le panneau.",
      done: (count: number) => `${count} rôle(s) reconnu(s).`,
    },
    welcome: {
      title: "Accueil des membres",
      todo: "Message de bienvenue, rôles automatiques : page Onboarding du panneau.",
      done: "Messages d'accueil actifs.",
    },
    tickets: {
      title: "Tickets",
      todo: "Un support en salons privés : page Tickets du panneau, puis /ticket panel.",
      done: "Tickets actifs.",
    },
    automod: {
      title: "Auto-modération",
      todo: "Spam, liens, invitations, majuscules, mots interdits : page Auto-Mod du panneau.",
      done: "Au moins un filtre actif.",
    },
    antiRaid: {
      title: "Anti-raid",
      todo: "Détecte les arrivées en rafale et verrouille le serveur : page Anti-Raid du panneau.",
      done: "Anti-raid actif.",
    },
    logs: {
      title: "Journal des messages",
      todo: "Garde une trace des messages modifiés ou supprimés : page Community du panneau.",
      done: "Journal actif.",
    },
  },
  pickAlerts: "Choisir le salon d'alertes",
  alertsSaved: (channel: string) => `Les alertes iront dans ${channel}.`,
  forbidden: "Seuls les administrateurs peuvent configurer le bot.",
} as const;
