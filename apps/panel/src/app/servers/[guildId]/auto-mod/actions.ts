"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isIdList, isIdOrNull, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { setAutomod } from "@/lib/panel-db/tools/tools";
import type { AutomodSettings } from "@/lib/panel-db/tools/tools-schema";

const RULES = ["spam", "links", "words", "mentions", "caps", "invites"] as const;

/** Saves every auto-moderation rule at once. Words are trimmed, lowercased and deduplicated by the database. */
export async function saveAutomod(guildId: string, change: AutomodSettings): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    !RULES.every((rule) => typeof change?.[rule] === "boolean") ||
    !Array.isArray(change.bannedWords) ||
    change.bannedWords.length > 100 ||
    !change.bannedWords.every((word) => typeof word === "string" && word.trim().length <= 32) ||
    !Number.isInteger(change.muteMinutes) ||
    change.muteMinutes < 1 ||
    change.muteMinutes > 40320 ||
    !isIdList(change.exemptRoleIds, 20) ||
    !isIdOrNull(change.logChannelId)
  ) {
    return {
      ok: false,
      error: "invalid",
      message: "Check the fields: up to 100 words of 32 characters, and a mute between 1 minute and 28 days.",
    };
  }

  try {
    await setAutomod(id, change);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
