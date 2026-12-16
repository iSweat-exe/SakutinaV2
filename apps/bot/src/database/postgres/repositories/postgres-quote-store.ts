import { and, eq, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { marketQuote, marketQuoteCandle } from "@/database/postgres/schema/index.ts";
import type { QuoteStore, StockQuote } from "@/domain/market/nasdaq.ts";

const QUARTER_MS = 15 * 60_000;
const DAY_MS = 24 * 3_600_000;
/** Les bougies de 15 min servent aux périodes courtes du panneau : un mois suffit. */
const QUARTER_RETENTION_MS = 30 * DAY_MS;

/**
 * Le dernier cours lu de chaque symbole, sur PostgreSQL (`market_quote`) : donnée publique, commune à tous les
 * serveurs. Chaque lecture alimente aussi les bougies de 15 min et du jour (`market_quote_candle`) du graphique du panneau.
 */
export class PostgresQuoteStore implements QuoteStore {
  constructor(private readonly db: Database) {}

  async latest(symbol: string): Promise<StockQuote | null> {
    const [row] = await this.db.select().from(marketQuote).where(eq(marketQuote.symbol, symbol));

    return row
      ? {
          symbol: row.symbol,
          priceCents: row.priceCents,
          previousCloseCents: row.previousCloseCents,
          source: row.source,
          fetchedAt: row.fetchedAt,
        }
      : null;
  }

  async save(quote: StockQuote): Promise<void> {
    const values = {
      priceCents: quote.priceCents,
      previousCloseCents: quote.previousCloseCents,
      source: quote.source,
      fetchedAt: quote.fetchedAt,
    };

    await this.db
      .insert(marketQuote)
      .values({ symbol: quote.symbol, ...values })
      .onConflictDoUpdate({ target: marketQuote.symbol, set: values });

    await this.record(quote);
  }

  private async record(quote: StockQuote): Promise<void> {
    const at = quote.fetchedAt.getTime();
    const price = quote.priceCents;

    for (const [period, size] of [
      ["15m", QUARTER_MS],
      ["1d", DAY_MS],
    ] as const) {
      await this.db
        .insert(marketQuoteCandle)
        .values({
          symbol: quote.symbol,
          period,
          bucket: new Date(Math.floor(at / size) * size),
          open: price,
          high: price,
          low: price,
          close: price,
        })
        .onConflictDoUpdate({
          target: [marketQuoteCandle.symbol, marketQuoteCandle.period, marketQuoteCandle.bucket],
          set: {
            high: sql`greatest(${marketQuoteCandle.high}, excluded.high)`,
            low: sql`least(${marketQuoteCandle.low}, excluded.low)`,
            close: sql`excluded.close`,
          },
        });
    }

    await this.db
      .delete(marketQuoteCandle)
      .where(and(eq(marketQuoteCandle.period, "15m"), lt(marketQuoteCandle.bucket, new Date(at - QUARTER_RETENTION_MS))));
  }
}
