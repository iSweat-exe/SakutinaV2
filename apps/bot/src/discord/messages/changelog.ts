/** Journal des nouveautés : `/bot changelog` et l'annonce dans le salon choisi. */
export const changelogMessages = {
  description: "Voir les nouveautés du bot, version par version",
  title: (version: string, title: string) => `Version ${version} : ${title}`,
  announceTitle: (version: string) => `Nouveautés de la version ${version}`,
  announceFooter: "Les versions précédentes se relisent avec /bot changelog.",
  page: (page: number, pages: number) => `Version ${page} sur ${pages}`,
  older: "Plus ancienne",
  newer: "Plus récente",
} as const;
