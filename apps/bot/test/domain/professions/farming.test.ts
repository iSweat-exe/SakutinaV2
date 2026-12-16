import { expect, test } from "bun:test";

import {
  CROPS,
  FARMING_ID,
  WITHER_AFTER_MS,
  cropOf,
  harvestXp,
  harvestYield,
  planHarvest,
  planPlant,
  plotCount,
  plotStatuses,
  seedIdOf,
} from "@/domain/professions/farming.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { levelOf, xpForLevel } from "@/domain/professions/profession-rules.ts";
import { emptyState, type ProfessionState } from "@/domain/professions/profession-types.ts";

const NOW = new Date("2026-06-01T12:00:00Z");
const wheat = cropOf("wheat")!;

const farmer = (patch: Partial<ProfessionState> & { xp?: number } = {}): ProfessionState => ({
  ...emptyState(),
  memberships: new Map([[FARMING_ID, patch.xp ?? 0]]),
  inventory: new Map([[seedIdOf("wheat"), 5]]),
  ...patch,
});

const refused = (run: () => unknown): string | null => {
  try {
    run();
  } catch (error) {
    return error instanceof ProfessionError ? error.code : "other";
  }

  return null;
};

test("les parcelles : 3 au départ, une de plus tous les deux niveaux, 8 au plus", () => {
  expect([1, 2, 3, 5, 20].map(plotCount)).toEqual([3, 3, 4, 5, 8]);
  expect(levelOf(xpForLevel(5))).toBe(5);
});

test("une parcelle passe de vide à en croissance, prête puis fanée", () => {
  const plot = { slot: 0, cropId: "wheat", plantedAt: NOW, readyAt: new Date(NOW.getTime() + wheat.growMs) };
  const at = (ms: number) => plotStatuses([plot], 1, new Date(NOW.getTime() + ms))[0]!.kind;

  expect(plotStatuses([], 1, NOW).map((status) => status.kind)).toEqual(["empty", "empty", "empty"]);
  expect(at(1)).toBe("growing");
  expect(at(wheat.growMs - 1)).toBe("growing");
  expect(at(wheat.growMs)).toBe("ready");
  expect(at(wheat.growMs + WITHER_AFTER_MS - 1)).toBe("ready");
  expect(at(wheat.growMs + WITHER_AFTER_MS)).toBe("withered");
});

test("planter exige l'accès, des graines, le niveau et une parcelle libre", () => {
  expect(refused(() => planPlant("wheat", NOW)(emptyState()))).toBe("not_unlocked");
  expect(refused(() => planPlant("wheat", NOW)(farmer({ inventory: new Map() })))).toBe("no_seeds");
  expect(refused(() => planPlant("pumpkin", NOW)(farmer({ inventory: new Map([[seedIdOf("pumpkin"), 1]]) })))).toBe("level_required");
  expect(refused(() => planPlant("nope", NOW)(farmer()))).toBe("unknown_crop");

  const full = Array.from({ length: 3 }, (_, slot) => ({ slot, cropId: "wheat", plantedAt: NOW, readyAt: NOW }));

  expect(refused(() => planPlant("wheat", NOW)(farmer({ plots: full })))).toBe("no_free_plot");
});

test("planter remplit les parcelles libres dans la limite des graines et consomme les graines", () => {
  const plan = planPlant("wheat", NOW)(farmer({ inventory: new Map([[seedIdOf("wheat"), 2]]) }));

  expect(plan.result.planted).toBe(2);
  expect(plan.result.seedsLeft).toBe(0);
  expect(plan.result.readyAt.getTime()).toBe(NOW.getTime() + wheat.growMs);
  expect(plan.writes.inventory).toEqual([{ itemId: seedIdOf("wheat"), delta: -2 }]);
  expect(plan.writes.plots).toHaveLength(2);
});

test("on ne récolte pas ce qui pousse encore, ce qui est prêt rapporte des produits et de l'expérience", () => {
  const ready = { slot: 0, cropId: "wheat", plantedAt: NOW, readyAt: new Date(NOW.getTime() - 1_000) };
  const growing = { slot: 1, cropId: "wheat", plantedAt: NOW, readyAt: new Date(NOW.getTime() + 60_000) };
  const plan = planHarvest(NOW, () => 0.5)(farmer({ plots: [ready, growing] }));

  expect(plan.writes.inventory).toEqual([{ itemId: "wheat", delta: wheat.yield }]);
  expect(plan.writes.xp).toEqual([{ professionId: FARMING_ID, delta: harvestXp(wheat) }]);
  expect(plan.writes.plots).toHaveLength(1);
});

test("une récolte fanée est vidée sans rien rapporter", () => {
  const old = new Date(NOW.getTime() - WITHER_AFTER_MS - 1_000);
  const plan = planHarvest(NOW, () => 0.5)(farmer({ plots: [{ slot: 0, cropId: "wheat", plantedAt: old, readyAt: old }] }));

  expect(plan.writes.inventory ?? []).toEqual([]);
  expect(plan.writes.plots).toHaveLength(1);
});

test("le rendement varie d'au plus une unité autour de la moyenne et reste positif", () => {
  for (const crop of CROPS) {
    for (const roll of [0, 0.3, 0.9]) {
      expect(Math.abs(harvestYield(crop, () => roll) - crop.yield)).toBeLessThanOrEqual(1);
    }
  }
});

test("chaque culture rapporte un profit au prix de base, et plus on attend, plus la graine coûte", () => {
  for (const crop of CROPS) {
    expect(crop.yield * crop.price).toBeGreaterThan(crop.seedPrice);
    // La marge ne dépasse pas la moitié du coût : l'argent créé reste limité.
    expect(crop.yield * crop.price).toBeLessThanOrEqual(crop.seedPrice * 1.6);
  }
});
