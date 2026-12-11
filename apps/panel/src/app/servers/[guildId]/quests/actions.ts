"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { COMMUNITY_MINT_BP } from "@/lib/panel-db/achievements/achievements-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type SaveQuestSettingsResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

/** Saves the quest switch, the server time zone and the community cap. The database decides who may and validates each value. */
export async function saveQuestSettings(
  guildId: string,
  change: Readonly<{ questsEnabled: boolean; timezone: string; communityMintBp: number }>,
): Promise<SaveQuestSettingsResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.questsEnabled !== "boolean" ||
    typeof change.timezone !== "string" ||
    change.timezone.length > 64 ||
    !Number.isInteger(change.communityMintBp) ||
    change.communityMintBp < COMMUNITY_MINT_BP.min ||
    change.communityMintBp > COMMUNITY_MINT_BP.max
  ) {
    return { ok: false, error: "invalid", message: "One of the values is out of range." };
  }

  try {
    await setProgressFeatures(id, {
      questsEnabled: change.questsEnabled,
      timezone: change.timezone,
      communityMintBp: change.communityMintBp,
    });

    return { ok: true };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's settings." };
    }

    if (error instanceof PanelDataError && /invalid/.test(error.message)) {
      return { ok: false, error: "invalid", message: "That time zone or value is not valid." };
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}
