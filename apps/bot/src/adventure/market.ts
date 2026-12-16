import type { StockAsset, StockView } from "@sakutina/activity-protocol";
import { EconomyError } from "@/domain/economy/economy-error.ts";
import { MARKET_FEE_PERCENT, NASDAQ_MAX_SHARES, saleProceeds } from "@/domain/economy/economy-rules.ts";
import type { ShareTrade } from "@/domain/economy/economy-market.ts";
import { dayChangePercent } from "@/domain/market/nasdaq.ts";
import type { Ctx, Handlers } from "./context.ts";

/** The stock exchange: the server is always the counterparty, exactly as with `/market`. */
export const marketHandlers: Pick<Handlers, "market" | "market_trade"> = {
  async market({ deps, guildId, memberId }) {
    const [market, account, quote] = await Promise.all([
      deps.economy.market(guildId),
      deps.economy.getAccount(guildId, memberId),
      deps.quotes.current(),
    ]);
    const dayAgo = market.dayAgoCents;
    const casino: StockView = {
      asset: "casino",
      name: "Action Casino",
      priceCents: market.priceCents,
      changePercent: dayAgo && dayAgo > 0 ? ((market.priceCents - dayAgo) / dayAgo) * 100 : null,
      held: account.shares,
      holdingValue: Math.floor((account.shares * market.pools.casino) / market.pools.shares),
      tradable: true,
      maxHeld: null,
      feePercent: MARKET_FEE_PERCENT,
    };
    const nasdaq: StockView = {
      asset: "nasdaq",
      name: "Action Nasdaq",
      priceCents: quote?.priceCents ?? 0,
      changePercent: quote ? dayChangePercent(quote) : null,
      held: account.nasdaqShares,
      holdingValue: quote && account.nasdaqShares > 0 ? saleProceeds(account.nasdaqShares, quote.priceCents).proceeds : 0,
      tradable: deps.quotes.tradable(quote),
      maxHeld: NASDAQ_MAX_SHARES,
      feePercent: MARKET_FEE_PERCENT,
    };

    return { stocks: [casino, nasdaq] };
  },

  async market_trade(ctx, action) {
    const trade = await execute(
      ctx,
      action.asset,
      action.side,
      action.count,
      ctx.key(`market:${action.asset}:${action.side}`, action.requestId),
    );

    return {
      asset: action.asset,
      side: action.side,
      shares: action.count,
      // What actually moved: the price plus fees paid, or the proceeds net of fees.
      value: trade ? (action.side === "buy" ? trade.value + trade.fee : trade.value - trade.fee) : 0,
      fee: trade?.fee ?? 0,
      replayed: trade === null,
    };
  },
};

/** `null` when the order was a replay of one already booked. */
async function execute(
  { deps, guildId, memberId }: Ctx,
  asset: StockAsset,
  side: "buy" | "sell",
  count: number,
  key: string,
): Promise<ShareTrade | null> {
  if (asset === "casino") {
    const done =
      side === "buy"
        ? await deps.economy.buyShares(guildId, memberId, count, key)
        : await deps.economy.sellShares(guildId, memberId, count, key);

    return done.replayed ? null : done;
  }

  const quote = await deps.quotes.current();

  if (!deps.quotes.tradable(quote)) {
    throw new EconomyError("market_closed");
  }

  const done =
    side === "buy"
      ? await deps.economy.buyNasdaq(guildId, memberId, count, key, quote.priceCents)
      : await deps.economy.sellNasdaq(guildId, memberId, count, key, quote.priceCents);

  return done.replayed ? null : done;
}
