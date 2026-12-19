/** Rappels d'échéance des tâches de l'équipe (page /dev/todo du panneau), envoyés en message privé au développeur assigné. */
export const todoReminderMessages = {
  footer: "Rappel automatique de la liste de tâches de l'équipe.",
  titles: {
    "24h": "Échéance dans moins de 24 heures",
    "1h": "Échéance dans moins d'une heure",
    late: "Échéance dépassée",
  },
  body: (title: string, deadlineUnix: number, late: boolean, blockedBy: readonly string[]) =>
    [
      `La tâche **${title}** t'est assignée.`,
      late
        ? `Son échéance était <t:${deadlineUnix}:f> (<t:${deadlineUnix}:R>).`
        : `Échéance : <t:${deadlineUnix}:f> (<t:${deadlineUnix}:R>).`,
      blockedBy.length > 0 ? `Elle dépend d'une tâche non terminée : ${blockedBy.map((name) => `**${name}**`).join(", ")}.` : null,
      "Passe-la en « terminée » dans la page /dev/todo du panneau, ou change son échéance, pour ne plus être relancé.",
    ]
      .filter(Boolean)
      .join("\n"),
} as const;
