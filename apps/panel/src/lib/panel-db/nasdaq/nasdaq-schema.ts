/** Shape returned by `panel_nasdaq` and `panel_nasdaq_candles`, and their validation (no I/O). */
import { isPeriod, parseCandles, type Candle, type Period } from "../market/market-schema";

/** The Nasdaq-100 share of one server: the quote the bot last read and what members hold at that price. */
export type Nasdaq = Readonly<{
  symbol: string;
  /** Last price read, in hundredths of a coin (1 coin = 1 US dollar); `null` until a source has answered once. */
  priceCents: number | null;
  /** Previous close when the source gives it: the day change is computed against it. */
  previousCloseCents: number | null;
  source: string | null;
  /** When the price was read (ms since epoch); `null` with no price. */
  fetchedAt: number | null;
  holders: number;
  sharesHeld: number;
  /** What the members' shares are worth at the last price, i.e. what the reserve would owe if all were sold. */
  valueHeld: number;
}>;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const isPositive = (value: unknown): value is number => isCount(value) && value > 0;

/** Validates the JSON of `panel_nasdaq`; `null` for anything that does not have the expected shape. */
export function parseNasdaq(value: unknown): Nasdaq | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;
  const hasPrice = v.price_cents !== null && v.price_cents !== undefined;
  const fetchedAt = typeof v.fetched_at === "string" ? Date.parse(v.fetched_at) : Number.NaN;

  if (
    typeof v.symbol !== "string" ||
    !v.symbol ||
    (hasPrice && (!isPositive(v.price_cents) || typeof v.source !== "string" || !v.source || !Number.isFinite(fetchedAt))) ||
    (v.previous_close_cents != null && !isPositive(v.previous_close_cents)) ||
    !isCount(v.holders) ||
    !isCount(v.shares_held) ||
    !isCount(v.value_held)
  ) {
    return null;
  }

  return {
    symbol: v.symbol,
    priceCents: hasPrice ? (v.price_cents as number) : null,
    previousCloseCents: hasPrice && v.previous_close_cents != null ? (v.previous_close_cents as number) : null,
    source: hasPrice ? (v.source as string) : null,
    fetchedAt: hasPrice ? fetchedAt : null,
    holders: v.holders,
    sharesHeld: v.shares_held,
    valueHeld: v.value_held,
  };
}

/** Day change in percent against the previous close, or `null` without one. */
export function nasdaqChange(nasdaq: Pick<Nasdaq, "priceCents" | "previousCloseCents">): number | null {
  const { priceCents, previousCloseCents } = nasdaq;

  return priceCents !== null && previousCloseCents ? ((priceCents - previousCloseCents) / previousCloseCents) * 100 : null;
}

/** Past this age the bot no longer lets members trade: the card flags the quote as stale. */
export const NASDAQ_TRADE_MAX_AGE_MS = 15 * 60_000;

/** The Nasdaq-100 share's candles for one period (hundredths of a coin, no volume: the price comes from the exchange). */
export type NasdaqCandles = Readonly<{ symbol: string; period: Period; candles: ReadonlyArray<Candle> }>;

/** Validates the JSON of `panel_nasdaq_candles`; `null` for anything that does not have the expected shape. */
export function parseNasdaqCandles(value: unknown): NasdaqCandles | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;
  const candles = parseCandles(v.candles);

  if (typeof v.symbol !== "string" || !v.symbol || !isPeriod(v.period) || !candles) {
    return null;
  }

  return { symbol: v.symbol, period: v.period, candles };
}
