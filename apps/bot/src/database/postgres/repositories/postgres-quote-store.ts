import { eq } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { marketQuote } from "@/database/postgres/schema/index.ts";
import type { QuoteStore, StockQuote } from "@/domain/market/nasdaq.ts";

/** Le dernier cours lu de chaque symbole, sur PostgreSQL (`market_quote`) : donnée publique, commune à tous les serveurs. */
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
  }
}
