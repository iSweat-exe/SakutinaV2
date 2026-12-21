export const verificationMessages = {
  description: "Publier un portail de vérification anti-bot dans un salon",
  channelOption: "Salon où publier le bouton de vérification",
  roleOption: "Rôle donné au membre qui réussit la vérification",
  titleOption: "Titre du message (Vérification par défaut)",
  labelOption: "Texte du bouton (Vérifier par défaut)",
  defaultTitle: "Vérification",
  defaultLabel: "Vérifier",

  gateBody: (guildName: string) =>
    `Pour accéder à **${guildName}**, prouvez que vous êtes un humain. Le bouton ci-dessous vous donne un lien personnel vers une page web où vous passerez un test (CAPTCHA). La page vous explique, avant tout, quelles données sont enregistrées, pourquoi, et qui peut les lire.`,

  createdTitle: "Portail publié",
  created: (channel: string, role: string) =>
    `Le portail est publié dans ${channel}. Un membre qui réussit la vérification reçoit ${role}. Le suivi des vérifications et la désactivation du portail sont dans le panneau web.`,
  unavailableTitle: "Vérification indisponible",
  unavailable:
    "La vérification anti-bot n'est pas configurée sur ce bot (secrets VERIFICATION_API_SECRET, VERIFICATION_HASH_SALT et TURNSTILE_SECRET_KEY). Contactez l'opérateur du bot.",
  badChannel: "Je ne peux pas écrire dans ce salon. Vérifiez mes permissions.",
  badRole:
    "Ce rôle ne peut pas être donné par le bot : il est géré par une intégration, c'est @everyone, ou il est au-dessus de mon rôle le plus haut.",
  missingPermission: "Il me manque la permission « Gérer les rôles » pour donner ce rôle.",
  tooMany: "Ce serveur a déjà 10 portails. Désactivez-en un dans le panneau avant d'en créer un autre.",
  failedTitle: "Publication impossible",
  failed: "Je n'ai pas pu publier le portail. Réessayez dans un instant.",

  linkTitle: "Votre lien de vérification",
  link: (minutes: number) =>
    `Ouvrez le lien ci-dessous pour passer la vérification. Il est **personnel**, valable **${minutes} minutes** et ne fonctionne **qu'une seule fois**. Ne le partagez avec personne.\n\nLa page détaille les données enregistrées (adresse IP hachée, navigateur, pays), leur durée de conservation et qui peut les lire. En continuant sur cette page, vous acceptez la politique de confidentialité et les conditions d'utilisation.`,
  openButton: "Ouvrir la page de vérification",
  alreadyTitle: "Déjà vérifié",
  already: (role: string) => `Vous avez déjà le rôle ${role}.`,
  limitedTitle: "Trop de demandes",
  limited: "Vous avez demandé plusieurs liens en peu de temps. Patientez quelques minutes avant d'en demander un nouveau.",
  closedTitle: "Portail fermé",
  closed: "Ce portail de vérification n'existe plus ou a été désactivé par le personnel.",

  alert: {
    title: "Membre à risque vérifié",
    description: (member: string, score: number, level: string) =>
      `${member} vient de passer la vérification avec un score de risque **${score}/100** (${level}). Le rôle a été donné ; aucune sanction n'est appliquée automatiquement. C'est à vous de décider.`,
    scoreField: "Score de risque",
    reasonsField: "Antécédents détectés",
    noOrigin:
      "Les antécédents viennent de l'ensemble des serveurs qui utilisent Sakutina ; ni leur nom ni l'identité des comptes concernés ne sont communiqués.",
    levels: { moderate: "moyen", high: "élevé" },
    reasons: {
      raid: (n: number) => `Participation à un raid ×${n}`,
      nuke: (n: number) => `Destruction de salons ou de rôles ×${n}`,
      ban: (n: number) => `Banni d'un serveur ×${n}`,
      sharedIp: (n: number) => `${n} autres comptes vérifiés depuis la même connexion (30 jours)`,
      sharedFingerprint: (n: number) => `${n} autres comptes avec le même navigateur (30 jours)`,
      proxy: "Connexion via un VPN ou un proxy",
      automation: "Client qui ressemble à un outil automatisé",
    },
  },
  roleFailedAlert: (member: string, role: string) =>
    `${member} a réussi la vérification mais je n'ai pas pu lui donner ${role} (hiérarchie ou permission). Donnez-le-lui à la main.`,
  roleFailedTitle: "Rôle non donné",
} as const;
