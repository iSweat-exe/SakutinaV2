"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setAnnounceChannel } from "@/lib/panel-db/achievements/achievements";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type SaveChannelResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

/** Saves the announce channel. The database decides who may and that the channel is known; this refuses malformed input early. */
export async function saveAnnounceChannel(guildId: string, channelId: string | null): Promise<SaveChannelResult> {
  const id = guildIdOrNotFound(guildId);

  if (channelId !== null && (typeof channelId !== "string" || !/^\d{5,25}$/.test(channelId))) {
    return { ok: false, error: "invalid", message: "That channel is not valid." };
  }

  try {
    await setAnnounceChannel(id, channelId);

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
