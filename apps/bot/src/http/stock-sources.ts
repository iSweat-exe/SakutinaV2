import type { QuoteSource, SourceQuote } from "@/domain/market/nasdaq.ts";
import { NASDAQ } from "@/domain/market/nasdaq.ts";

/**
 * Sources gratuites et sans clé du cours de l'action Nasdaq, (voir `defaultQuoteSources` pour l'ordre). Chacune renvoie
 * `null` au moindre problème (réseau, délai de 4 s, statut, format inattendu) : `QuoteService` essaie la suivante.
 */
const TIMEOUT_MS = 4_000;
const BROWSER = "Mozilla/5.0 (compatible; Sakutina/1.0)";

export type FetchLike = (
  url: string,
  init?: Readonly<{ headers?: Record<string, string>; signal?: AbortSignal }>,
) => Promise<Pick<Response, "ok" | "status" | "text">>;

/** Un prix en centièmes depuis un nombre (`441.9`) ou un texte (`"$1,441.90"`) ; `null` si ce n'est pas un prix. */
export function toCents(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[$,\s]/g, "")) : Number.NaN;

  return Number.isFinite(number) && number > 0 ? Math.round(number * 100) : null;
}

async function read(fetchLike: FetchLike, url: string, headers: Record<string, string> = {}): Promise<string | null> {
  try {
    const response = await fetchLike(url, { headers: { "user-agent": BROWSER, ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });

    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

const parseJson = (body: string | null): unknown => {
  try {
    return body === null ? null : JSON.parse(body);
  } catch {
    return null;
  }
};

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

/** Stooq : un CSV d'une ligne (`Symbol,Date,Time,Open,High,Low,Close,Volume`), `N/D` quand le symbole est inconnu. Sans clôture précédente. */
export function stooqSource(fetchLike: FetchLike = fetch as unknown as FetchLike, baseUrl = "https://stooq.com"): QuoteSource {
  return {
    name: "stooq",
    async fetch(symbol): Promise<SourceQuote | null> {
      const body = await read(fetchLike, `${baseUrl}/q/l/?s=${encodeURIComponent(symbol.toLowerCase())}.us&f=sd2t2ohlcv&h&e=csv`);
      const row = body?.trim().split(/\r?\n/)[1]?.split(",");
      const priceCents = toCents(row?.[6]);

      return priceCents === null ? null : { priceCents, previousCloseCents: null, source: "stooq" };
    },
  };
}

/** Yahoo Finance (point d'accès public du graphique) : prix du marché et clôture précédente dans `meta`. */
export function yahooSource(
  fetchLike: FetchLike = fetch as unknown as FetchLike,
  baseUrl = "https://query1.finance.yahoo.com",
): QuoteSource {
  return {
    name: "yahoo",
    async fetch(symbol): Promise<SourceQuote | null> {
      const json = record(
        parseJson(
          await read(fetchLike, `${baseUrl}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`, {
            accept: "application/json",
          }),
        ),
      );
      const result = (record(json?.chart)?.result as unknown[] | null | undefined)?.[0];
      const meta = record(record(result)?.meta);
      const priceCents = toCents(meta?.regularMarketPrice);

      return priceCents === null
        ? null
        : { priceCents, previousCloseCents: toCents(meta?.chartPreviousClose ?? meta?.previousClose), source: "yahoo" };
    },
  };
}

/** Nasdaq.com : dernier prix échangé (`"$441.90"`) et variation, dont on tire la clôture précédente. */
export function nasdaqComSource(fetchLike: FetchLike = fetch as unknown as FetchLike, baseUrl = "https://api.nasdaq.com"): QuoteSource {
  return {
    name: "nasdaq",
    async fetch(symbol): Promise<SourceQuote | null> {
      const json = record(
        parseJson(
          await read(fetchLike, `${baseUrl}/api/quote/${encodeURIComponent(symbol)}/info?assetclass=${NASDAQ.assetClass}`, {
            accept: "application/json, text/plain, */*",
          }),
        ),
      );
      const primary = record(record(json?.data)?.primaryData);
      const priceCents = toCents(primary?.lastSalePrice);

      if (priceCents === null) {
        return null;
      }

      const change = typeof primary?.netChange === "string" ? Number(primary.netChange.replace(/[$,\s+]/g, "")) : Number.NaN;
      const previous = Number.isFinite(change) ? priceCents - Math.round(change * 100) : null;

      return { priceCents, previousCloseCents: previous !== null && previous > 0 ? previous : null, source: "nasdaq" };
    },
  };
}

/** Les sources dans l'ordre d'essai : Yahoo et Nasdaq.com donnent la clôture précédente (variation du jour), Stooq en dernier recours (cours seul). */
export function defaultQuoteSources(fetchLike: FetchLike = fetch as unknown as FetchLike): readonly QuoteSource[] {
  return [yahooSource(fetchLike), nasdaqComSource(fetchLike), stooqSource(fetchLike)];
}
