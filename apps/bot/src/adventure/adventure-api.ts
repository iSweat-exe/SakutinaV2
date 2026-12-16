import type { AdventureAction, AdventureActionType, AdventureReply, AdventureResults } from "@sakutina/activity-protocol";
import { logger } from "@/shared/logger.ts";
import { accountHandlers } from "./account.ts";
import type { AdventureDeps, Ctx, Handlers } from "./context.ts";
import { failureOf } from "./errors.ts";
import { jobHandlers } from "./jobs.ts";
import { marketHandlers } from "./market.ts";
import { FishingLines } from "./professions/fishing-lines.ts";
import { questHandlers } from "./quests.ts";
import { RateLimiter } from "./rate-limit.ts";
import { shopHandlers } from "./shop.ts";

/** The player, as the signed session token states it. The request body never carries it. */
export type AdventureIdentity = Readonly<{ guildId: string; memberId: string }>;

/** Actions that change something: they also draw on the stricter bucket. */
const READ_ONLY: ReadonlySet<AdventureActionType> = new Set(["overview", "quests", "shop", "inventory", "market", "jobs", "job_view"]);

/**
 * Adventure mode server: the account screens of the Activity. It owns no rule: each action calls the service the matching
 * slash command calls (cooldowns, ledger and idempotency included), for the guild and member of the session.
 */
export class AdventureApi {
  private readonly lines: FishingLines;
  private readonly handlers: Handlers;
  // A screen polls a few times a second at most (the fishing bite); a click on a button is far rarer.
  private readonly requests: RateLimiter;
  private readonly actions: RateLimiter;

  constructor(
    private readonly deps: AdventureDeps,
    limits: Readonly<{ now?: () => number }> = {},
  ) {
    this.lines = new FishingLines(deps.fishing);
    this.requests = new RateLimiter(20, 6, limits.now);
    this.actions = new RateLimiter(6, 1.5, limits.now);
    this.handlers = {
      ...accountHandlers,
      ...questHandlers,
      ...shopHandlers,
      ...marketHandlers,
      ...jobHandlers(this.lines),
    };
  }

  async handle<T extends AdventureActionType>(
    identity: AdventureIdentity,
    action: Extract<AdventureAction, { type: T }>,
  ): Promise<AdventureReply<T>> {
    const { guildId, memberId } = identity;
    const limited =
      this.requests.take(`${guildId}:${memberId}`) ?? (READ_ONLY.has(action.type) ? null : this.actions.take(`${guildId}:${memberId}`));

    if (limited !== null) {
      return { ok: false, error: "rate_limited", details: { remainingMs: limited } };
    }

    try {
      const settings = await this.deps.guilds.settings(guildId);
      const ctx: Ctx = {
        guildId,
        memberId,
        now: this.deps.now?.() ?? new Date(),
        deps: this.deps,
        settings,
        key: (type, requestId) => `adv:${type}:${memberId}:${requestId}`,
      };
      // The handler table is typed per action; indexing it with a union of actions loses the pairing, so it is restored here.
      const handler = this.handlers[action.type] as (context: Ctx, request: AdventureAction) => Promise<AdventureResults[T]>;
      const data = await handler(ctx, action);
      const account = await this.deps.economy.getAccount(guildId, memberId);

      return { ok: true, data, balance: { wallet: account.wallet, bank: account.bank, currency: settings.currencyName } };
    } catch (error) {
      const refusal = failureOf(error);

      if (refusal) {
        return refusal;
      }

      logger.error("Adventure action failed", { action: action.type, error: error instanceof Error ? error.message : String(error) });

      return { ok: false, error: "internal" };
    }
  }

  /** Shutdown: stops the fishing timers (lines still in the water are abandoned, bait refunded, at the next start). */
  dispose(): void {
    this.lines.dispose();
  }
}
