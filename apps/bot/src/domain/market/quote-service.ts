import {
  NASDAQ,
  QUOTE_FRESH_MS,
  QUOTE_TRADE_MAX_AGE_MS,
  plausibleAgainst,
  validCents,
  type QuoteSource,
  type QuoteStore,
  type StockQuote,
} from "@/domain/market/nasdaq.ts";
import { logger } from "@/shared/logger.ts";

/**
 * Le cours de l'action Nasdaq, lu sur plusieurs sources gratuites dans l'ordre : la première qui répond avec un cours
 * valable et plausible gagne, les autres ne sont pas appelées. Si toutes échouent, le dernier cours connu est gardé :
 * il se montre (avec son âge) mais ne sert plus à échanger au-delà de 15 minutes. Un seul rafraîchissement à la fois,
 * même si dix membres ouvrent le marché en même temps.
 */
export class QuoteService {
  private inFlight: Promise<StockQuote | null> | null = null;

  constructor(
    private readonly sources: readonly QuoteSource[],
    private readonly store: QuoteStore,
    private readonly symbol: string = NASDAQ.symbol,
    private readonly now: () => number = Date.now,
  ) {}

  /** Le cours courant : le dernier lu s'il a moins d'une minute, sinon une nouvelle lecture, sinon le dernier connu (ou `null`). */
  async current(): Promise<StockQuote | null> {
    const last = await this.store.latest(this.symbol);

    if (last && this.now() - last.fetchedAt.getTime() < QUOTE_FRESH_MS) {
      return last;
    }

    return (await this.refresh()) ?? last;
  }

  /** Relit le cours sur les sources, dans l'ordre. `null` si aucune ne donne un cours valable. */
  refresh(): Promise<StockQuote | null> {
    this.inFlight ??= this.readSources().finally(() => {
      this.inFlight = null;
    });

    return this.inFlight;
  }

  /** Ce cours est-il assez récent pour échanger ? */
  tradable(quote: StockQuote | null): quote is StockQuote {
    return quote !== null && this.now() - quote.fetchedAt.getTime() <= QUOTE_TRADE_MAX_AGE_MS;
  }

  private async readSources(): Promise<StockQuote | null> {
    const previous = await this.store.latest(this.symbol);

    for (const source of this.sources) {
      const read = await source.fetch(this.symbol).catch(() => null);

      if (!read || !validCents(read.priceCents) || (read.previousCloseCents !== null && !validCents(read.previousCloseCents))) {
        logger.warn("Stock quote source failed", { source: source.name, symbol: this.symbol });
        continue;
      }

      if (!plausibleAgainst(read.priceCents, previous, this.now())) {
        logger.warn("Stock quote source gave an implausible price", {
          source: source.name,
          symbol: this.symbol,
          priceCents: read.priceCents,
        });
        continue;
      }

      const quote: StockQuote = { ...read, symbol: this.symbol, fetchedAt: new Date(this.now()) };
      await this.store.save(quote);

      return quote;
    }

    return null;
  }
}
