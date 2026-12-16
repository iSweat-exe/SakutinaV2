import type { JobMoveReply, JobView, PriceView } from "@sakutina/activity-protocol";
import { MAX_BATCH } from "@/domain/professions/profession-rules.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import type { Ctx, Handlers } from "./context.ts";
import { AdventureError } from "./errors.ts";
import { farmingGame } from "./professions/farming.ts";
import { fishingGame } from "./professions/fishing.ts";
import type { FishingLines } from "./professions/fishing-lines.ts";
import { summaryOf } from "./professions/summary.ts";

const unknown = (professionId: string) => new ProfessionError("unknown_profession", { professionId });

/**
 * Professions: access, inventory, buying inputs and selling products are common to all (`ProfessionService`). What is
 * specific to one profession is its file in `professions/`; adding one is a case in `view` and in `move` here, a union member in
 * the protocol (`JobAction`, `JobView`, `JobMoveResult`) and a screen in `apps/activity/src/features/adventure/jobs/`.
 */
export function jobHandlers(
  lines: FishingLines,
): Pick<Handlers, "jobs" | "job_unlock" | "job_buy" | "job_sell" | "job_sell_all" | "job_view" | "job_move"> {
  const fishing = fishingGame(lines);

  async function view(ctx: Ctx, professionId: string): Promise<JobView> {
    switch (professionId) {
      case "farming":
        return farmingGame.view(ctx);
      case "fishing":
        return fishing.view(ctx);
      default:
        throw unknown(professionId);
    }
  }

  return {
    async jobs({ deps, guildId, memberId }) {
      const [overview, inventory, market] = await Promise.all([
        deps.professions.overview(guildId, memberId),
        deps.professions.inventory(guildId, memberId),
        deps.professions.market(guildId),
      ]);
      const prices: PriceView[] = market.flatMap((entry) =>
        entry.quotes.map((quote) => ({
          itemId: quote.item.id,
          name: deps.texts.item(quote.item.id),
          professionId: entry.professionId,
          rarity: quote.item.rarity,
          rarityName: deps.texts.rarity(quote.item.rarity),
          price: quote.price,
          basePrice: quote.item.basePrice,
          percent: quote.percent,
        })),
      );

      return {
        professions: overview.map((status) => summaryOf(status, deps.texts)),
        stock: inventory.stacks.map((stack) => ({
          id: stack.item.id,
          name: deps.texts.item(stack.item.id),
          professionId: stack.item.professionId,
          kind: stack.item.kind,
          rarity: stack.item.rarity,
          rarityName: deps.texts.rarity(stack.item.rarity),
          quantity: stack.quantity,
          value: stack.value,
        })),
        stockValue: inventory.total,
        prices,
      };
    },

    async job_unlock({ deps, guildId, memberId, key }, action) {
      const run = await deps.professions.unlock(guildId, memberId, action.professionId, key("job:unlock", action.requestId));

      return run.replayed
        ? { professionId: action.professionId, price: 0, replayed: true }
        : { professionId: action.professionId, price: run.result.price, replayed: false };
    },

    async job_buy({ deps, guildId, memberId, key }, action) {
      if (action.quantity > MAX_BATCH) {
        throw new AdventureError("bad_request");
      }

      const run = await deps.professions.buy(guildId, memberId, action.itemId, action.quantity, key("job:buy", action.requestId));

      return run.replayed
        ? { itemId: action.itemId, name: deps.texts.item(action.itemId), quantity: action.quantity, cost: 0, replayed: true }
        : {
            itemId: action.itemId,
            name: deps.texts.item(action.itemId),
            quantity: run.result.quantity,
            cost: run.result.cost,
            replayed: false,
          };
    },

    async job_sell({ deps, guildId, memberId, key }, action) {
      const run = await deps.professions.sell(guildId, memberId, action.itemId, action.quantity, key("job:sell", action.requestId));

      return run.replayed
        ? { itemId: action.itemId, name: deps.texts.item(action.itemId), quantity: 0, total: 0, replayed: true }
        : {
            itemId: action.itemId,
            name: deps.texts.item(action.itemId),
            quantity: run.result.quote.quantity,
            total: run.result.quote.total,
            replayed: false,
          };
    },

    async job_sell_all({ deps, guildId, memberId, key }, action) {
      const done = await deps.professions.sellAll(guildId, memberId, key("job:sell-all", action.requestId));

      return {
        total: done.total,
        sales: done.sales.map((sale) => ({
          itemId: sale.item.id,
          name: deps.texts.item(sale.item.id),
          quantity: sale.quote.quantity,
          total: sale.quote.total,
        })),
        // Nothing sold: there was nothing to sell, or this very request already went through (its keys replay without paying).
        replayed: done.sales.length === 0,
      };
    },

    job_view: (ctx, action) => view(ctx, action.professionId),

    async job_move(ctx, { action }): Promise<JobMoveReply> {
      switch (action.professionId) {
        case "farming": {
          const result = await farmingGame.move(ctx, action);

          return { result, view: await farmingGame.view(ctx) };
        }
        case "fishing": {
          const result = await fishing.move(ctx, action);

          return { result, view: await fishing.view(ctx) };
        }
      }
    },
  };
}
