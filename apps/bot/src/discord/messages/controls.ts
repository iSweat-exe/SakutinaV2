export const controlsMessages = {
  days: (days: number) => `${days} j`,
  previous: "Précédent",
  next: "Suivant",
  page: (page: number) => `Page ${page}`,
  categoryPlaceholder: "Choisir un classement",
  periodLabel: "Période",
  depositAll: "Tout déposer",
  withdrawAll: "Tout retirer",
  custom: "Montant précis…",
  refresh: "Actualiser",
  confirmForget: "Effacer mes données",
  cancel: "Annuler",
} as const;
