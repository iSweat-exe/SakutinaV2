import type { FarmView, JobAction, JobMoveResult, PlotView } from "@sakutina/activity-protocol";
import { CROPS, seedIdOf, type PlotStatus } from "@/domain/professions/farming.ts";
import type { Ctx } from "../context.ts";

type FarmAction = Extract<JobAction, { professionId: "farming" }>;

function plotOf(status: PlotStatus, now: number, name: (id: string) => string): PlotView {
  switch (status.kind) {
    case "empty":
      return { slot: status.slot, state: "empty", cropId: null, cropName: null, remainingMs: null };
    case "growing":
      return {
        slot: status.slot,
        state: "growing",
        cropId: status.crop.id,
        cropName: name(status.crop.id),
        remainingMs: Math.max(status.readyAt.getTime() - now, 0),
      };
    case "ready":
      return {
        slot: status.slot,
        state: "ready",
        cropId: status.crop.id,
        cropName: name(status.crop.id),
        remainingMs: Math.max(status.witheredAt.getTime() - now, 0),
      };
    case "withered":
      return { slot: status.slot, state: "withered", cropId: status.crop.id, cropName: name(status.crop.id), remainingMs: null };
  }
}

/** The farm: `FarmingService` (plant, harvest) with seeds bought and harvests sold through `ProfessionService`. */
export const farmingGame = {
  async view({ deps, guildId, memberId, now }: Ctx): Promise<FarmView> {
    const [farm, market] = await Promise.all([deps.farming.farm(guildId, memberId), deps.professions.market(guildId)]);
    const prices = new Map(
      (market.find((entry) => entry.professionId === "farming")?.quotes ?? []).map((quote) => [quote.item.id, quote.price]),
    );
    const name = deps.texts.item;

    return {
      professionId: "farming",
      level: farm.level,
      xp: farm.xp,
      plots: farm.plots.map((status) => plotOf(status, now.getTime(), name)),
      crops: CROPS.map((crop) => ({
        id: crop.id,
        name: name(crop.id),
        seedId: seedIdOf(crop.id),
        seedName: name(seedIdOf(crop.id)),
        seedPrice: crop.seedPrice,
        growMs: crop.growMs,
        yield: crop.yield,
        sellPrice: prices.get(crop.id) ?? crop.price,
        rarity: crop.rarity,
        rarityName: deps.texts.rarity(crop.rarity),
        minLevel: crop.minLevel,
        seeds: farm.seeds.get(seedIdOf(crop.id)) ?? 0,
      })),
    };
  },

  async move({ deps, guildId, memberId, now }: Ctx, action: FarmAction): Promise<JobMoveResult> {
    if (action.move === "plant") {
      const planted = await deps.farming.plant(guildId, memberId, action.cropId);

      return {
        professionId: "farming",
        move: "plant",
        cropName: deps.texts.item(planted.crop.id),
        planted: planted.planted,
        remainingMs: Math.max(planted.readyAt.getTime() - now.getTime(), 0),
        seedsLeft: planted.seedsLeft,
      };
    }

    const harvest = await deps.farming.harvest(guildId, memberId);

    return {
      professionId: "farming",
      move: "harvest",
      gathered: [...harvest.gathered].map(([itemId, quantity]) => ({ itemId, name: deps.texts.item(itemId), quantity })),
      withered: harvest.withered,
      xp: harvest.xp,
      levelUp: harvest.levelAfter > harvest.levelBefore ? harvest.levelAfter : null,
    };
  },
};
