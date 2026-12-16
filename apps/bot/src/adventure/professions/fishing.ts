import type { FishCatch, FishingView, JobAction, JobMoveResult } from "@sakutina/activity-protocol";
import { BAIT_ID, BITE_WINDOW_MS, CAST_COOLDOWN_MS, FISH, FISHING_ID, type Fish } from "@/domain/professions/fishing.ts";
import { itemOf } from "@/domain/professions/catalog.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import { AdventureError } from "../errors.ts";
import type { Ctx } from "../context.ts";
import type { FishingLines } from "./fishing-lines.ts";

type FishingAction = Extract<JobAction, { professionId: "fishing" }>;

/**
 * Fishing from the Activity: cast, wait for the bite (the client polls `job_view`), reel in. The bite time is never sent
 * before it happens; the service refuses a reaction faster than a human and one after the window.
 */
export function fishingGame(lines: FishingLines) {
  async function prices(ctx: Ctx): Promise<ReadonlyMap<string, number>> {
    const market = await ctx.deps.professions.market(ctx.guildId);

    return new Map((market.find((entry) => entry.professionId === FISHING_ID)?.quotes ?? []).map((quote) => [quote.item.id, quote.price]));
  }

  const catchOf = (ctx: Ctx, fish: Fish, sellPrice: number): FishCatch => ({
    id: fish.id,
    name: ctx.deps.texts.item(fish.id),
    rarity: fish.rarity,
    rarityName: ctx.deps.texts.rarity(fish.rarity),
    sellPrice,
    xp: fish.xp,
  });

  async function view(ctx: Ctx): Promise<FishingView> {
    const { deps, guildId, memberId, now } = ctx;
    const [status, sellPrices] = await Promise.all([deps.fishing.status(guildId, memberId), prices(ctx)]);

    if (!status) {
      throw new ProfessionError("not_unlocked", { professionId: FISHING_ID });
    }

    const cast = status.cast;
    const active = cast !== null && (cast.state === "waiting" || cast.state === "biting");
    const mine = lines.owns(guildId, memberId);
    const phase = !active ? "idle" : !mine ? "elsewhere" : cast.state === "biting" ? "biting" : "waiting";

    return {
      professionId: "fishing",
      level: status.level,
      xp: status.xp,
      bait: status.bait,
      baitPrice: itemOf(BAIT_ID)?.basePrice ?? 0,
      phase,
      remainingMs: phase === "biting" && cast?.expiresAt ? Math.max(cast.expiresAt.getTime() - now.getTime(), 0) : null,
      windowMs: BITE_WINDOW_MS,
      cooldownMs: !active && cast?.finishedAt ? Math.max(cast.finishedAt.getTime() + CAST_COOLDOWN_MS - now.getTime(), 0) : 0,
      fish: FISH.map((fish) => ({
        id: fish.id,
        name: deps.texts.item(fish.id),
        rarity: fish.rarity,
        rarityName: deps.texts.rarity(fish.rarity),
        sellPrice: sellPrices.get(fish.id) ?? fish.price,
        minLevel: fish.minLevel,
      })),
    };
  }

  async function move(ctx: Ctx, action: FishingAction): Promise<JobMoveResult> {
    const { deps, guildId, memberId } = ctx;

    if (action.move === "cast") {
      const cast = await deps.fishing.cast(guildId, memberId);

      lines.start(guildId, memberId, cast.biteAt);

      return { professionId: "fishing", move: "cast", baitLeft: cast.baitLeft };
    }

    if (!lines.owns(guildId, memberId)) {
      // A line cast from Discord is reeled in there: its message must be the one to change.
      const status = await deps.fishing.status(guildId, memberId);

      if (status?.cast && (status.cast.state === "waiting" || status.cast.state === "biting")) {
        throw new AdventureError("cast_elsewhere");
      }

      return { professionId: "fishing", move: "reel", outcome: "none", fish: null, levelUp: null };
    }

    const outcome = await deps.fishing.reel(guildId, memberId);

    if (outcome.kind !== "none") {
      lines.release(guildId, memberId);
    }

    if (outcome.kind !== "caught") {
      return { professionId: "fishing", move: "reel", outcome: outcome.kind, fish: null, levelUp: null };
    }

    return {
      professionId: "fishing",
      move: "reel",
      outcome: "caught",
      fish: catchOf(ctx, outcome.fish, (await prices(ctx)).get(outcome.fish.id) ?? outcome.fish.price),
      levelUp: outcome.levelAfter > outcome.levelBefore ? outcome.levelAfter : null,
    };
  }

  return { view, move };
}
