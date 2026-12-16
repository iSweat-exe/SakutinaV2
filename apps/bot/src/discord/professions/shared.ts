import { discordTime, formatCoins } from "@/discord/formatting.ts";
import { replyOnEconomyError } from "@/discord/commands/economy/shared.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, warningPanel, type Panel } from "@/discord/ui/panels.ts";
import { respondPrivately, type Repliable } from "@/discord/ui/replies.ts";
import { ProfessionError } from "@/domain/professions/profession-error.ts";
import type { Rarity } from "@/domain/professions/profession-types.ts";

const text = messages.job;

export const professionName = (id: string): string => text.professions[id]?.name ?? id;

export const itemName = (id: string): string => text.items[id] ?? id;

export const rarityName = (rarity: Rarity): string => text.rarities[rarity];

/** « Minutes » ou « heures » d'une durée de pousse, en lecture humaine. */
export function growthLabel(ms: number): string {
  const minutes = Math.round(ms / 60_000);

  return minutes >= 60 ? `${minutes / 60} h` : `${minutes} min`;
}

function refusal(error: ProfessionError, currency: string): Panel {
  const errors = text.errors;
  const details = error.details;
  const professionLabel = professionName(details.professionId ?? "");

  switch (error.code) {
    case "unknown_profession":
      return errorPanel({ category: "economy", title: errors.title, description: errors.unknownProfession });
    case "unknown_item":
      return errorPanel({ category: "economy", title: errors.title, description: errors.unknownItem });
    case "not_unlocked":
      return errorPanel({ category: "economy", title: errors.title, description: errors.notUnlocked(professionLabel) });
    case "already_unlocked":
      return warningPanel({ category: "economy", title: errors.title, description: errors.alreadyUnlocked(professionLabel) });
    case "level_required":
      return warningPanel({ category: "economy", title: errors.title, description: errors.levelRequired(details.level ?? 1) });
    case "not_enough_items":
      return errorPanel({ category: "economy", title: errors.title, description: errors.notEnoughItems(details.available ?? 0) });
    case "invalid_quantity":
      return errorPanel({ category: "economy", title: errors.title, description: errors.invalidQuantity(details.max ?? 1) });
    case "payout_limit":
      return warningPanel({
        category: "economy",
        title: errors.title,
        description: errors.payoutLimit(formatCoins(details.max ?? 0, currency)),
      });
    case "no_free_plot":
      return warningPanel({ category: "economy", title: errors.title, description: errors.noFreePlot(details.max ?? 0) });
    case "no_seeds":
      return warningPanel({ category: "economy", title: errors.title, description: errors.noSeeds });
    case "nothing_ready":
      return warningPanel({ category: "economy", title: errors.title, description: errors.nothingReady });
    case "unknown_crop":
      return errorPanel({ category: "economy", title: errors.title, description: errors.unknownCrop });
    case "no_bait":
      return warningPanel({ category: "economy", title: errors.title, description: errors.noBait });
    case "cast_active":
      return warningPanel({ category: "economy", title: errors.title, description: errors.castActive });
    case "cooldown":
      return warningPanel({
        category: "economy",
        title: errors.title,
        description: errors.cooldown(discordTime(new Date(Date.now() + (details.remainingMs ?? 0)), "R")),
      });
  }
}

/** Exécute une opération de métier ; un refus de métier ou d'économie devient un panneau clair et privé. */
export async function replyOnProfessionError(interaction: Repliable, currency: string, run: () => Promise<void>): Promise<void> {
  await replyOnEconomyError(interaction, currency, async () => {
    try {
      await run();
    } catch (error) {
      if (error instanceof ProfessionError) {
        await respondPrivately(interaction, refusal(error, currency));

        return;
      }

      throw error;
    }
  });
}
