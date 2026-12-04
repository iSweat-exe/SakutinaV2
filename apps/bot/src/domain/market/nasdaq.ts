import { MARKET_FEE_PERCENT } from "@/domain/economy/economy-rules.ts";

/**
 * L'action Nasdaq : une entreprise du marché dont le cours n'est PAS fait par l'activité des joueurs mais lu sur la
 * bourse (l'ETF Invesco QQQ, qui suit le Nasdaq-100). 1 pièce vaut 1 dollar : un cours de 441,90 $ est de 441,90
 * pièces. Le serveur est la contrepartie (comme pour l'action Casino) : l'argent passe par la réserve.
 */
export const NASDAQ = { id: "nasdaq", symbol: "QQQ", name: "Nasdaq 100", assetClass: "etf" } as const;

/** Un cours lu sur une source, en centièmes (de dollar, donc de pièce). */
export type SourceQuote = Readonly<{
  priceCents: number;
  /** Clôture précédente quand la source la donne : sert à la variation du jour. */
  previousCloseCents: number | null;
  /** Nom de la source (`stooq`, `yahoo`, `nasdaq`). */
  source: string;
}>;

/** Le cours gardé par le bot : celui de la dernière lecture réussie. Public (aucune donnée de membre), commun à tous les serveurs. */
export type StockQuote = SourceQuote & Readonly<{ symbol: string; fetchedAt: Date }>;

/** Une source de cours gratuite. Renvoie `null` au moindre problème (réseau, délai, format) : la suivante prend le relais. */
export interface QuoteSource {
  readonly name: string;
  fetch(symbol: string): Promise<SourceQuote | null>;
}

/** Persistance du dernier cours connu (une ligne par symbole). */
export interface QuoteStore {
  latest(symbol: string): Promise<StockQuote | null>;
  save(quote: StockQuote): Promise<void>;
}

/** Un cours plus ancien que ça est relu avant d'être utilisé. */
export const QUOTE_FRESH_MS = 60_000;
/** Au-delà, plus aucun échange : un cours trop vieux se jouerait contre le marché. */
export const QUOTE_TRADE_MAX_AGE_MS = 15 * 60_000;
/** Un cours qui s'écarte de plus de ça du précédent (de moins de 3 jours) est une erreur de lecture, pas du marché. */
export const QUOTE_MAX_JUMP_PERCENT = 30;
const QUOTE_JUMP_WINDOW_MS = 3 * 24 * 3_600_000;
/** Plafond de bon sens d'un cours en centièmes (10 millions de dollars). */
const MAX_PRICE_CENTS = 1_000_000_000;

/** Un nombre de centièmes valable : entier strictement positif, sous le plafond. */
export const validCents = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_PRICE_CENTS;

/** Le cours a-t-il pu bouger autant en si peu de temps ? Sans cours précédent récent, tout est plausible. */
export function plausibleAgainst(priceCents: number, previous: StockQuote | null, now: number): boolean {
  if (!previous || now - previous.fetchedAt.getTime() > QUOTE_JUMP_WINDOW_MS) {
    return true;
  }

  return Math.abs(priceCents - previous.priceCents) * 100 <= previous.priceCents * QUOTE_MAX_JUMP_PERCENT;
}

/** Ce que coûte l'achat de `count` actions : valeur arrondie au profit du serveur, plus 1 % de frais. */
export function purchaseCost(count: number, priceCents: number): Readonly<{ value: number; fee: number; cost: number }> {
  const value = Math.ceil((count * priceCents) / 100);
  const fee = Math.ceil((value * MARKET_FEE_PERCENT) / 100);

  return { value, fee, cost: value + fee };
}

/** Ce que rapporte la vente de `count` actions : valeur arrondie au profit du serveur, moins 1 % de frais. */
export function saleProceeds(count: number, priceCents: number): Readonly<{ value: number; fee: number; proceeds: number }> {
  const value = Math.floor((count * priceCents) / 100);
  const fee = Math.floor((value * MARKET_FEE_PERCENT) / 100);

  return { value, fee, proceeds: value - fee };
}

/** Variation du jour en pour cent (« 1,01 »), ou `null` sans clôture précédente. */
export function dayChangePercent(quote: SourceQuote): number | null {
  const previous = quote.previousCloseCents;

  return previous && previous > 0 ? ((quote.priceCents - previous) / previous) * 100 : null;
}
