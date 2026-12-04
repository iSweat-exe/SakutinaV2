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

/**
 * Plusieurs sources d'effets (boutique, mariage) : les boosts s'additionnent (110 % et 150 % donnent 160 %), les
 * protections se réunissent.
 */
export function combineEffects(...sources: readonly EconomyEffects[]): EconomyEffects {
  return {
    async boostPercent(guildId, memberId, target, at) {
      const percents = await Promise.all(sources.map((source) => source.boostPercent(guildId, memberId, target, at)));

      return 100 + percents.reduce((total, percent) => total + Math.max(0, percent - 100), 0);
    },

    async boostsOf(guildId, target, at) {
      const merged = new Map<string, number>();

      for (const source of sources) {
        for (const [memberId, percent] of await source.boostsOf(guildId, target, at)) {
          merged.set(memberId, (merged.get(memberId) ?? 100) + Math.max(0, percent - 100));
        }
      }

      return merged;
    },

    async shielded(guildId, at) {
      const sets = await Promise.all(sources.map((source) => source.shielded(guildId, at)));

      return new Set(sets.flatMap((set) => [...set]));
    },
  };
}
