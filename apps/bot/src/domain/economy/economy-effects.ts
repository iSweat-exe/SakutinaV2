/**
 * Ce que la boutique accorde et que l'économie respecte : boosts de gains et protection contre l'impôt. L'économie
 * ne connaît que cette lecture ; la boutique les écrit (voir `domain/shop`).
 */
export type BoostTarget = "work" | "daily" | "interest";

export interface EconomyEffects {
  /** Multiplicateur actif d'un membre en pourcentage (100 = aucun boost). */
  boostPercent(guildId: string, memberId: string, target: BoostTarget, at: Date): Promise<number>;

  /** Boosts actifs de tout le serveur pour une cible : membre → pourcentage (> 100). */
  boostsOf(guildId: string, target: BoostTarget, at: Date): Promise<ReadonlyMap<string, number>>;

  /** Membres protégés de l'impôt à l'instant `at`. */
  shielded(guildId: string, at: Date): Promise<ReadonlySet<string>>;
}

/** Sans boutique : aucun boost, aucune protection. */
export const noEffects: EconomyEffects = {
  boostPercent: async () => 100,
  boostsOf: async () => new Map(),
  shielded: async () => new Set(),
};
