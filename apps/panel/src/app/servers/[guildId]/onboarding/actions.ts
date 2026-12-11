"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isIdList, isIdOrNull, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { setOnboarding } from "@/lib/panel-db/tools/tools";
import type { OnboardingSettings } from "@/lib/panel-db/tools/tools-schema";

/** Saves the welcome, farewell and direct-message settings and the roles given on arrival. */
export async function saveOnboarding(guildId: string, change: OnboardingSettings): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.welcomeEnabled !== "boolean" ||
    typeof change.farewellEnabled !== "boolean" ||
    typeof change.dmEnabled !== "boolean" ||
    !isIdOrNull(change.welcomeChannelId) ||
    !isIdOrNull(change.farewellChannelId) ||
    !isText(change.welcomeMessage, 1, 500) ||
    !isText(change.farewellMessage, 1, 500) ||
    !isText(change.dmMessage, 1, 1000) ||
    !isIdList(change.autoRoleIds, 5)
  ) {
    return {
      ok: false,
      error: "invalid",
      message: "Check the messages: each needs some text (500 characters, 1000 for the direct message).",
    };
  }

  if ((change.welcomeEnabled && !change.welcomeChannelId) || (change.farewellEnabled && !change.farewellChannelId)) {
    return { ok: false, error: "invalid", message: "Pick a channel before turning a message on." };
  }

  try {
    await setOnboarding(id, change);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
