import { bigint, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0062_nasdaq_candles.sql` (les migrations font foi). Cours en centièmes. */
export const marketQuoteCandle = pgTable(
  "market_quote_candle",
  {
    symbol: text("symbol").notNull(),
    /** `15m` ou `1d`. */
    period: text("period").notNull(),
    bucket: timestamp("bucket", { withTimezone: true }).notNull(),
    open: bigint("open", { mode: "number" }).notNull(),
    high: bigint("high", { mode: "number" }).notNull(),
    low: bigint("low", { mode: "number" }).notNull(),
    close: bigint("close", { mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.symbol, table.period, table.bucket] })],
);
