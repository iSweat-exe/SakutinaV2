import type { QuoteStore, StockQuote } from "@/domain/market/nasdaq.ts";

/** Stockage de développement et de test : le dernier cours par symbole, perdu au redémarrage. */
export class MemoryQuoteStore implements QuoteStore {
  readonly quotes = new Map<string, StockQuote>();

  async latest(symbol: string): Promise<StockQuote | null> {
    return this.quotes.get(symbol) ?? null;
  }

  async save(quote: StockQuote): Promise<void> {
    this.quotes.set(quote.symbol, quote);
  }
}
