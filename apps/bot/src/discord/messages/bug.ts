/** `/bug report` : un formulaire (fenêtre Components V2) qui envoie un rapport à l'équipe du bot. */
export const bugMessages = {
  report: {
    description: "Signaler un bug à l'équipe du bot",
    title: "Rapport envoyé",
    modalTitle: "Signaler un bug",
    intro:
      "Décrivez le problème avec vos mots. L'équipe du bot lira ce rapport dans son panneau. N'y mettez ni mot de passe ni information privée : seul ce que vous écrivez ici est envoyé (avec ce serveur et la version du bot).",
    areaLabel: "Où est le problème ?",
    areaPlaceholder: "Choisir une zone",
    areas: {
      commands: "Une commande du bot",
      economy: "Argent, boutique, marché",
      casino: "Casino",
      professions: "Métiers (ferme, pêche)",
      activity: "L'Activity Discord",
      panel: "Le panneau web",
      other: "Autre chose",
    },
    titleLabel: "Résumé en une phrase",
    titlePlaceholder: "Ex. : le bouton Récolter ne répond pas",
    descriptionLabel: "Que se passe-t-il ?",
    descriptionPlaceholder: "Ce que vous voyez, et ce que vous attendiez.",
    stepsLabel: "Comment le reproduire ? (facultatif)",
    stepsPlaceholder: "1. J'ouvre… 2. Je clique… 3. Il se passe…",
    thanks: "Merci, l'équipe du bot a bien reçu votre rapport. Vous ne recevrez pas forcément de réponse, mais il sera lu.",
    invalid: "Le résumé et la description sont obligatoires, dans la limite de longueur du formulaire.",
    rateLimited: (max: number) => `Vous avez déjà envoyé ${max} rapports cette heure : réessayez plus tard.`,
    errorTitle: "Rapport non envoyé",
  },
} as const;
