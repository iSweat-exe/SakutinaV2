export const helpMessages = {
  description: "Voir les commandes que vous pouvez utiliser ici",
  title: "Commandes",
  intro: "Tapez `/` puis le nom d'une commande : Discord détaille ses options.",
  group: (name: string, description: string) => `**/${name}** : ${description}`,
  subcommands: (names: readonly string[]) => `-# ${names.join(", ")}`,
  directNote: (names: readonly string[]) =>
    `En message privé, seules ${names.map((name) => `\`/${name}\``).join(", ")} fonctionnent. Les autres commandes demandent un serveur où le bot est installé.`,
  guildNote: (names: readonly string[]) =>
    `En message privé ou après installation sur votre compte, seules ${names.map((name) => `\`/${name}\``).join(", ")} fonctionnent.`,
} as const;
