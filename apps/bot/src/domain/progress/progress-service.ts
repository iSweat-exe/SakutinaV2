import { levelOf } from "@/domain/community/xp.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import type { AutoXpSource, LevelUp, ProgressSettings, XpGain, XpSource } from "@/domain/progress/progress-types.ts";
import { XpLimiter } from "@/domain/progress/xp-limiter.ts";
import { levelReward } from "@/domain/progress/xp-rules.ts";

/** Ce que la progression demande à l'économie : la réserve du serveur et un versement depuis elle. Aucune pièce n'est créée. */
export interface RewardPayer {
  reserve(guildId: string): Promise<number>;
  /** Verse `amount` à `memberId` depuis la réserve (dans la limite de son solde) ; renvoie ce qui est versé. La même clé ne paie qu'une fois. */
  pay(guildId: string, memberId: string, amount: number, key: string, reason: string): Promise<number>;
}

export const PROGRESS_SETTINGS_TTL_MS = 10_000;
/** Niveaux payés au plus par gain : un gain géant (XP d'un succès) ne verse pas des centaines de niveaux d'un coup. */
const MAX_LEVELS_PER_GAIN = 25;

/**
 * XP, niveaux et récompenses. Les pièces viennent de la réserve, dans la limite d'un budget par jour (une part de la
 * réserve fixée par le serveur) : un jour de récompenses ne peut pas la vider, et aucune pièce n'est créée.
 */
export class ProgressService {
  private readonly cache = new Map<string, Readonly<{ settings: ProgressSettings; expiresAt: number }>>();

  constructor(
    private readonly store: ProgressStore,
    private readonly payer: RewardPayer,
    private readonly clock: () => Date = () => new Date(),
    private readonly limiter: XpLimiter = new XpLimiter(),
  ) {}

  async settings(guildId: string): Promise<ProgressSettings> {
    const cached = this.cache.get(guildId);

    if (cached && cached.expiresAt > this.clock().getTime()) {
      return cached.settings;
    }

    const settings = await this.store.settings(guildId);
    this.cache.set(guildId, { settings, expiresAt: this.clock().getTime() + PROGRESS_SETTINGS_TTL_MS });

    return settings;
  }

  /** XP d'un message, d'une minute de vocal ou d'une réaction : `null` si la progression est coupée ou si le délai/plafond l'interdit. */
  async autoXp(guildId: string, memberId: string, source: AutoXpSource): Promise<XpGain | null> {
    const settings = await this.settings(guildId);

    if (!settings.enabled) {
      return null;
    }

    const amount = this.limiter.take(guildId, memberId, source, settings, this.clock());

    return amount > 0 ? this.grantXp(guildId, memberId, amount, source) : null;
  }

  /** Donne de l'XP (gain automatique, événement, succès…), puis paie les niveaux franchis. */
  async grantXp(guildId: string, memberId: string, amount: number, source: XpSource): Promise<XpGain> {
    const at = this.clock();
    const total = await this.store.gainXp(guildId, memberId, amount, source, at);
    const level = levelOf(total);
    const rewarded = await this.store.claimLevels(guildId, memberId, level);
    const levelUps: LevelUp[] = [];

    if (level > rewarded) {
      const settings = await this.settings(guildId);

      for (let next = rewarded + 1; next <= Math.min(level, rewarded + MAX_LEVELS_PER_GAIN); next += 1) {
        const coins = settings.enabled ? await this.payCoins(guildId, memberId, await this.levelCoins(guildId, settings), `level:${next}`, `level:${guildId}:${memberId}:${next}`) : 0;

        await this.store.record({ guildId, memberId, kind: "level_up", ref: String(next), coins, detail: { level: next, xp_total: total }, at });
        levelUps.push({ level: next, coins });
      }
    }

    return { xp: amount, total, levelUps };
  }

  /**
   * Verse des pièces de récompense depuis la réserve, dans la limite du budget du jour. Renvoie ce qui est versé
   * (0 si le budget du jour est épuisé). `reason` figure au grand livre ; la même `key` ne paie qu'une fois.
   */
  async payCoins(guildId: string, memberId: string, wanted: number, reason: string, key: string): Promise<number> {
    if (wanted <= 0) {
      return 0;
    }

    const settings = await this.settings(guildId);
    const reserve = await this.payer.reserve(guildId);
    const day = this.clock().toISOString().slice(0, 10);
    const granted = await this.store.claimBudget(guildId, day, wanted, Math.floor((Math.max(reserve, 0) * settings.rewardBudgetPermille) / 1000));

    return granted > 0 ? this.payer.pay(guildId, memberId, granted, key, reason) : 0;
  }

  /** Ajoute un événement à la chronologie d'un membre. */
  record(event: Parameters<ProgressStore["record"]>[0]): Promise<void> {
    return this.store.record(event);
  }

  /** `/me forget` : l'XP par heure, la chronologie et les compteurs du jour de ce membre. */
  async forget(guildId: string, memberId: string): Promise<void> {
    this.limiter.forget(guildId, memberId);
    await this.store.forget(guildId, memberId);
  }

  /** Purge de rétention (30 jours). */
  purgeExpired(now: Date): Promise<number> {
    this.limiter.sweep(now);

    return this.store.purgeExpired(new Date(now.getTime() - 30 * 24 * 3_600_000));
  }

  private async levelCoins(guildId: string, settings: ProgressSettings): Promise<number> {
    return levelReward(await this.payer.reserve(guildId), settings);
  }
}
