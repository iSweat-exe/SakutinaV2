import {
  NEIGHBOUR_SATURATION_WEIGHT,
  OWN_SATURATION_WEIGHT,
  PRESSURE_HALF_LIFE_MS,
  PRESSURE_HALF_SATURATION_MILLI,
  PRESSURE_PER_UNIT_MILLI,
  PRICE_MAX_PERCENT,
  PRICE_MIN_PERCENT,
} from "@/domain/professions/profession-rules.ts";
import type { MarketEntry } from "@/domain/professions/profession-types.ts";

/**
 * Offre et demande, par serveur et par denrée. Chaque unité vendue ajoute de la « pression » à sa denrée ; la pression
 * baisse seule (demi-vie de 8 h), ce qui ramène le prix vers sa base. Plus une denrée est saturée, plus son prix baisse ;
 * plus ses voisines (les autres produits du même métier) sont saturées, plus le sien monte, car la demande se reporte.
 * Le prix reste toujours entre 50 % et 150 % de la base. Calcul pur, sans horloge ni base : l'instant est un paramètre.
 */

/** Pression d'une denrée à l'instant `at`, après décroissance. */
export function pressureAt(entry: MarketEntry | undefined, at: Date): number {
  if (!entry || entry.pressureMilli <= 0) {
    return 0;
  }

  const elapsed = Math.max(at.getTime() - entry.updatedAt.getTime(), 0);

  return Math.floor(entry.pressureMilli * 0.5 ** (elapsed / PRESSURE_HALF_LIFE_MS));
}

/** Saturation de 0 (marché vide) à presque 1 (inondé). */
export function saturation(pressureMilli: number): number {
  const pressure = Math.max(pressureMilli, 0);

  return pressure / (pressure + PRESSURE_HALF_SATURATION_MILLI);
}

/** Pourcentage du prix de base, entier entre 50 et 150, pour une denrée de pression `own` et des voisines de pressions `neighbours`. */
export function pricePercent(ownPressureMilli: number, neighbourPressuresMilli: readonly number[]): number {
  const neighbours =
    neighbourPressuresMilli.length === 0
      ? 0
      : neighbourPressuresMilli.reduce((sum, pressure) => sum + saturation(pressure), 0) / neighbourPressuresMilli.length;
  const raw = 100 - OWN_SATURATION_WEIGHT * saturation(ownPressureMilli) + NEIGHBOUR_SATURATION_WEIGHT * neighbours;

  return Math.min(PRICE_MAX_PERCENT, Math.max(PRICE_MIN_PERCENT, Math.round(raw)));
}

/** Prix d'une unité au pourcentage donné : au moins 1. */
export const unitPrice = (basePrice: number, percent: number): number => Math.max(1, Math.floor((basePrice * percent) / 100));

export type SaleQuote = Readonly<{
  quantity: number;
  /** Total payé pour les `quantity` unités. */
  total: number;
  /** Prix de la première et de la dernière unité vendue (la pression monte à chaque unité). */
  firstUnit: number;
  lastUnit: number;
  /** Pression de la denrée après la vente. */
  pressureAfterMilli: number;
}>;

/**
 * Ce que rapporte la vente de `quantity` unités : chaque unité se vend au prix du moment, puis ajoute sa pression, donc
 * vendre d'un coup un gros stock ne rapporte pas plus que le vendre au fil du temps. `maxTotal` borne le total : la vente
 * s'arrête avant l'unité qui le dépasserait (`quantity` du résultat est alors la quantité vendue).
 */
export function quoteSale(
  basePrice: number,
  ownPressureMilli: number,
  neighbourPressuresMilli: readonly number[],
  quantity: number,
  maxTotal = Number.POSITIVE_INFINITY,
): SaleQuote {
  let pressure = ownPressureMilli;
  let total = 0;
  let sold = 0;
  let firstUnit = 0;
  let lastUnit = 0;

  for (let unit = 0; unit < quantity; unit += 1) {
    const price = unitPrice(basePrice, pricePercent(pressure, neighbourPressuresMilli));

    if (total + price > maxTotal) {
      break;
    }

    lastUnit = price;
    firstUnit = sold === 0 ? price : firstUnit;
    total += price;
    sold += 1;
    pressure += PRESSURE_PER_UNIT_MILLI;
  }

  return { quantity: sold, total, firstUnit, lastUnit, pressureAfterMilli: pressure };
}
