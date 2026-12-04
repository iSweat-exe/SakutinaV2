import type { BoostTarget, EconomyEffects } from "@/domain/economy/economy-effects.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import { MARRIAGE_DAILY_BOOST_PERCENT } from "@/domain/social/social-types.ts";

/**
 * Ce que le mariage accorde à l'économie : un bonus sur la récompense quotidienne (+10 %), payé par la réserve du serveur
 * comme un boost de la boutique. Il ne vaut que sur un serveur où le mariage est ouvert.
 */
export class MarriageEffects implements EconomyEffects {
  constructor(private readonly store: SocialStore) {}

  async boostPercent(guildId: string, memberId: string, target: BoostTarget): Promise<number> {
    if (target !== "daily") {
      return 100;
    }

    const settings = await this.store.settings(guildId);

    if (!settings.enabled || !settings.marriageEnabled) {
      return 100;
    }

    return (await this.store.marriageOf(memberId)) ? MARRIAGE_DAILY_BOOST_PERCENT : 100;
  }

  /** Les boosts en lot ne servent qu'aux intérêts : le mariage n'y touche pas. */
  async boostsOf(): Promise<ReadonlyMap<string, number>> {
    return new Map();
  }

  async shielded(): Promise<ReadonlySet<string>> {
    return new Set();
  }
}
