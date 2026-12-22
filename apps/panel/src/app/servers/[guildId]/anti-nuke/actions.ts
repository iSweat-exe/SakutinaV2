"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { requestAntiNuke, setAntiNuke } from "@/lib/panel-db/anti-nuke/anti-nuke";
import { validPatch, type RequestAction, type SettingsPatch } from "@/lib/panel-db/anti-nuke/anti-nuke-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type ActionError = "forbidden" | "invalid" | "unavailable";
export type ActionResult = Readonly<{ ok: true }> | Readonly<{ ok: false; error: ActionError }>;

function failure(error: unknown): ActionResult {
  if (error instanceof PanelForbiddenError) {
    return { ok: false, error: "forbidden" };
  }

  return { ok: false, error: error instanceof PanelDataError && /invalid/.test(error.message) ? "invalid" : "unavailable" };
}

/**
 * Changes some Anti-Nuke settings of one server. The database decides whether the signed-in user owns the server,
 * validates every value and logs the change; this only refuses malformed input early.
 */
export async function saveAntiNuke(guildId: string, patch: SettingsPatch): Promise<ActionResult> {
  const id = guildIdOrNotFound(guildId);

  if (!validPatch(patch)) {
    return { ok: false, error: "invalid" };
  }

  try {
    await setAntiNuke(id, patch);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

/** Asks the bot to take a snapshot or to restore the last one. It does so within seconds. */
export async function askAntiNuke(guildId: string, action: RequestAction): Promise<ActionResult> {
  const id = guildIdOrNotFound(guildId);

  if (action !== "snapshot" && action !== "restore") {
    return { ok: false, error: "invalid" };
  }

  try {
    await requestAntiNuke(id, action);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
