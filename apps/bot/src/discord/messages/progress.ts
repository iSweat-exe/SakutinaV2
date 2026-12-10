/** Progression : annonces de niveau, textes de `/me xp`. */
export const progressMessages = {
  levelUpTitle: "Niveau supérieur",
  levelUp: (member: string, level: number) => `${member} passe au niveau **${level}**.`,
  levelUpCoins: (member: string, level: number, amount: string) => `${member} passe au niveau **${level}** et reçoit **${amount}** de la réserve.`,
} as const;
