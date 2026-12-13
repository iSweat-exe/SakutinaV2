import type { CosmeticStore } from "@/domain/casino/cosmetic-store.ts";
import { DEVELOPER_COSMETICS, cosmeticKey, cosmeticRule } from "@/domain/casino/cosmetics.ts";
import type { EconomyService } from "@/domain/economy/economy-service.ts";

export class CosmeticError extends Error {
  constructor(readonly code: "unknown_item" | "already_owned" | "not_for_sale") {
    super(code);
  }
}

/** The Activity shop: what a member owns, and buying a priced cosmetic with the server's coins. */
export class CosmeticService {
  constructor(
    private readonly store: CosmeticStore,
    private readonly economy: EconomyService,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Bought items, plus the developer-only ones when the member develops the bot. */
  async owned(guildId: string, memberId: string, developer: boolean): Promise<string[]> {
    const bought = await this.store.owned(guildId, memberId);

    return developer ? [...new Set([...bought, ...DEVELOPER_COSMETICS])] : [...bought];
  }

  async buy(guildId: string, memberId: string, slot: string, id: string, developer: boolean): Promise<string[]> {
    const rule = cosmeticRule(slot, id);

    if (!rule) throw new CosmeticError("unknown_item");
    if (rule.price === undefined) throw new CosmeticError("not_for_sale");

    const key = cosmeticKey(rule.slot, rule.id);

    if ((await this.store.owned(guildId, memberId)).includes(key)) throw new CosmeticError("already_owned");

    // The ledger key makes a double click a replay, never a second debit.
    await this.economy.spendToReserve(guildId, memberId, rule.price, "activity:cosmetic", `cos:${guildId}:${memberId}:${key}`);
    await this.store.add(guildId, memberId, key, this.clock());

    return this.owned(guildId, memberId, developer);
  }

  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forget(guildId, memberId);
  }
}
