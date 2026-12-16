import {
  cropOf,
  planHarvest,
  planPlant,
  plotStatuses,
  type HarvestResult,
  type PlantResult,
  type PlotStatus,
} from "@/domain/professions/farming.ts";
import { FARMING_ID } from "@/domain/professions/farming.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { levelOf } from "@/domain/professions/profession-rules.ts";
import type { ProfessionStore } from "@/domain/professions/profession-store.ts";
import type { Clock } from "@/domain/professions/profession-service.ts";

export type Random = () => number;

export type FarmView = Readonly<{ level: number; xp: number; plots: readonly PlotStatus[]; seeds: ReadonlyMap<string, number> }>;

/** Gameplay de la ferme : planter, attendre, récolter. Les graines s'achètent et les récoltes se vendent par `ProfessionService`. */
export class FarmingService {
  constructor(
    private readonly store: ProfessionStore,
    private readonly clock: Clock = () => new Date(),
    private readonly random: Random = Math.random,
  ) {}

  /** La ferme du membre : parcelles, niveau, graines. */
  async farm(guildId: string, memberId: string): Promise<FarmView> {
    const state = await this.store.state(guildId, memberId);
    const xp = state.memberships.get(FARMING_ID);

    if (xp === undefined) {
      throw new ProfessionError("not_unlocked", { professionId: FARMING_ID });
    }

    const seeds = new Map([...state.inventory].filter(([id]) => id.startsWith("seed_")));

    return { level: levelOf(xp), xp, plots: plotStatuses(state.plots, levelOf(xp), this.clock()), seeds };
  }

  /** Plante `cropId` sur toutes les parcelles libres, dans la limite des graines. */
  async plant(guildId: string, memberId: string, cropId: string): Promise<PlantResult> {
    if (!cropOf(cropId)) {
      throw new ProfessionError("unknown_crop", { itemId: cropId });
    }

    const now = this.clock();

    return await this.store.act(guildId, memberId, now, planPlant(cropId, now));
  }

  /** Récolte tout ce qui est prêt et vide ce qui a fané. */
  harvest(guildId: string, memberId: string): Promise<HarvestResult> {
    const now = this.clock();

    return this.store.act(guildId, memberId, now, planHarvest(now, this.random));
  }
}
