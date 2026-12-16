import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { levelOf } from "@/domain/professions/profession-rules.ts";
import type {
  PlotRow,
  PlotWrite,
  ProfessionDefinition,
  ProfessionItem,
  ProfessionPlan,
  ProfessionState,
  Rarity,
} from "@/domain/professions/profession-types.ts";

export const FARMING_ID = "farming";

const MINUTE = 60_000;

/** Une culture : la graine s'achète, pousse en temps réel, puis donne `yield` produits en moyenne (le produit se revend au marché). */
export type Crop = Readonly<{
  /** Identifiant du produit récolté ; la graine s'appelle `seed_<id>`. */
  id: string;
  seedPrice: number;
  growMs: number;
  /** Quantité moyenne récoltée par parcelle (± 1 au hasard, la moyenne ne change pas). */
  yield: number;
  /** Prix de référence d'un produit. */
  price: number;
  rarity: Rarity;
  minLevel: number;
}>;

export const seedIdOf = (cropId: string): string => `seed_${cropId}`;

/**
 * Marge au prix de base : de 40 % à 50 % du coût des graines. Elle disparaît quand le marché est saturé (prix plancher à
 * 50 % : le produit se vend alors moins cher que la graine), ce qui borne le gain sans règle supplémentaire.
 */
export const CROPS: readonly Crop[] = [
  { id: "wheat", seedPrice: 20, growMs: 15 * MINUTE, yield: 4, price: 7, rarity: "common", minLevel: 1 },
  { id: "barley", seedPrice: 30, growMs: 30 * MINUTE, yield: 4, price: 11, rarity: "common", minLevel: 1 },
  { id: "corn", seedPrice: 50, growMs: 60 * MINUTE, yield: 5, price: 15, rarity: "uncommon", minLevel: 2 },
  { id: "potato", seedPrice: 80, growMs: 120 * MINUTE, yield: 6, price: 20, rarity: "uncommon", minLevel: 3 },
  { id: "pumpkin", seedPrice: 150, growMs: 240 * MINUTE, yield: 4, price: 55, rarity: "rare", minLevel: 5 },
];

export const cropOf = (cropId: string): Crop | undefined => CROPS.find((crop) => crop.id === cropId);

const items: readonly ProfessionItem[] = CROPS.flatMap((crop): ProfessionItem[] => [
  {
    id: seedIdOf(crop.id),
    professionId: FARMING_ID,
    kind: "input",
    basePrice: crop.seedPrice,
    rarity: crop.rarity,
    minLevel: crop.minLevel,
  },
  { id: crop.id, professionId: FARMING_ID, kind: "product", basePrice: crop.price, rarity: crop.rarity, minLevel: 1 },
]);

export const FARMING: ProfessionDefinition = { id: FARMING_ID, unlockPrice: 600, items };

/** Une récolte non ramassée se perd (elle fane) un jour après être prête. */
export const WITHER_AFTER_MS = 24 * 60 * MINUTE;
export const MAX_PLOTS = 8;

/** Nombre de parcelles : 3 au départ, une de plus tous les deux niveaux. */
export const plotCount = (level: number): number => Math.min(MAX_PLOTS, 3 + Math.floor((Math.max(level, 1) - 1) / 2));

/** Expérience d'une parcelle récoltée : un quart du prix de la graine. */
export const harvestXp = (crop: Crop): number => Math.max(1, Math.round(crop.seedPrice / 4));

export type PlotStatus =
  | Readonly<{ slot: number; kind: "empty" }>
  | Readonly<{ slot: number; kind: "growing"; crop: Crop; readyAt: Date }>
  | Readonly<{ slot: number; kind: "ready"; crop: Crop; witheredAt: Date }>
  | Readonly<{ slot: number; kind: "withered"; crop: Crop }>;

/** État de chaque parcelle ouverte à ce niveau, à l'instant `now`. */
export function plotStatuses(plots: readonly PlotRow[], level: number, now: Date): PlotStatus[] {
  const bySlot = new Map(plots.map((plot) => [plot.slot, plot]));

  return Array.from({ length: plotCount(level) }, (_, slot): PlotStatus => {
    const row = bySlot.get(slot);
    const crop = row ? cropOf(row.cropId) : undefined;

    if (!row || !crop) {
      return { slot, kind: "empty" };
    }

    if (now < row.readyAt) {
      return { slot, kind: "growing", crop, readyAt: row.readyAt };
    }

    const witheredAt = new Date(row.readyAt.getTime() + WITHER_AFTER_MS);

    return now >= witheredAt ? { slot, kind: "withered", crop } : { slot, kind: "ready", crop, witheredAt };
  });
}

/** Quantité récoltée sur une parcelle : la moyenne, une fois sur quatre une de moins et une fois sur quatre une de plus. */
export function harvestYield(crop: Crop, random: () => number): number {
  const roll = random();
  const delta = roll < 0.25 ? -1 : roll >= 0.75 ? 1 : 0;

  return Math.max(1, crop.yield + delta);
}

function levelIn(state: ProfessionState): number {
  const xp = state.memberships.get(FARMING_ID);

  if (xp === undefined) {
    throw new ProfessionError("not_unlocked", { professionId: FARMING_ID });
  }

  return levelOf(xp);
}

export type PlantResult = Readonly<{ crop: Crop; planted: number; readyAt: Date; seedsLeft: number }>;

/** Plante la culture sur toutes les parcelles libres, dans la limite des graines possédées. */
export function planPlant(cropId: string, now: Date) {
  return (state: ProfessionState): ProfessionPlan<PlantResult> => {
    const crop = cropOf(cropId);

    if (!crop) {
      throw new ProfessionError("unknown_crop", { itemId: cropId });
    }

    const level = levelIn(state);

    if (level < crop.minLevel) {
      throw new ProfessionError("level_required", { level: crop.minLevel, itemId: seedIdOf(crop.id) });
    }

    const seeds = state.inventory.get(seedIdOf(crop.id)) ?? 0;

    if (seeds <= 0) {
      throw new ProfessionError("no_seeds", { itemId: seedIdOf(crop.id) });
    }

    const taken = new Set(state.plots.map((plot) => plot.slot));
    const free = Array.from({ length: plotCount(level) }, (_, slot) => slot).filter((slot) => !taken.has(slot));

    if (free.length === 0) {
      throw new ProfessionError("no_free_plot", { max: plotCount(level) });
    }

    const slots = free.slice(0, seeds);
    const readyAt = new Date(now.getTime() + crop.growMs);
    const plots: PlotWrite[] = slots.map((slot) => ({ slot, plant: { cropId: crop.id, plantedAt: now, readyAt } }));

    return {
      writes: { inventory: [{ itemId: seedIdOf(crop.id), delta: -slots.length }], plots },
      result: { crop, planted: slots.length, readyAt, seedsLeft: seeds - slots.length },
    };
  };
}

export type HarvestResult = Readonly<{
  /** Produits récoltés, par culture. */
  gathered: ReadonlyMap<string, number>;
  /** Parcelles fanées, vidées sans rien rapporter. */
  withered: number;
  xp: number;
  levelBefore: number;
  levelAfter: number;
}>;

/** Récolte toutes les parcelles prêtes et vide celles qui ont fané. Rien de prêt ni de fané : refus. */
export function planHarvest(now: Date, random: () => number) {
  return (state: ProfessionState): ProfessionPlan<HarvestResult> => {
    const level = levelIn(state);
    const statuses = plotStatuses(state.plots, level, now);
    const gathered = new Map<string, number>();
    const cleared: PlotWrite[] = [];
    let withered = 0;
    let xp = 0;

    for (const status of statuses) {
      if (status.kind === "ready") {
        gathered.set(status.crop.id, (gathered.get(status.crop.id) ?? 0) + harvestYield(status.crop, random));
        xp += harvestXp(status.crop);
        cleared.push({ slot: status.slot, plant: null });
      } else if (status.kind === "withered") {
        withered += 1;
        cleared.push({ slot: status.slot, plant: null });
      }
    }

    if (cleared.length === 0) {
      throw new ProfessionError("nothing_ready");
    }

    const before = state.memberships.get(FARMING_ID) ?? 0;

    return {
      writes: {
        plots: cleared,
        inventory: [...gathered].map(([itemId, delta]) => ({ itemId, delta })),
        xp: xp > 0 ? [{ professionId: FARMING_ID, delta: xp }] : [],
      },
      result: { gathered, withered, xp, levelBefore: levelOf(before), levelAfter: levelOf(before + xp) },
    };
  };
}
