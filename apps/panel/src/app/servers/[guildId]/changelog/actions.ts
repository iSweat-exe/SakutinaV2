"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setChangelog } from "@/lib/panel-db/changelog/changelog";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type SaveChangelogResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

/** Saves the announcement switch and channel. The database decides who may and that the channel is known; this refuses malformed input early. */
export async function saveChangelog(
  guildId: string,
  change: Readonly<{ enabled: boolean; channelId: string | null }>,
): Promise<SaveChangelogResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.enabled !== "boolean" ||
    (change.channelId !== null && (typeof change.channelId !== "string" || !/^\d{5,25}$/.test(change.channelId)))
  ) {
    return { ok: false, error: "invalid", message: "That channel is not valid." };
  }

  if (change.enabled && change.channelId === null) {
    return { ok: false, error: "invalid", message: "Pick a channel before turning the announcement on." };
  }

  try {
    await setChangelog(id, { enabled: change.enabled, channelId: change.channelId });

    return { ok: true };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's settings." };
    }

    if (error instanceof PanelDataError && /invalid/.test(error.message)) {
      return { ok: false, error: "invalid", message: "That channel is not one the bot knows." };
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}
