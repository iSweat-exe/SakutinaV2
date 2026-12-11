"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { JOB_SWITCH_HOURS } from "@/lib/panel-db/achievements/achievements-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

export type SaveJobSettingsResult =
  Readonly<{ ok: true }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

/** Saves the jobs switch and the wait between two job changes. The database decides who may and validates each value. */
export async function saveJobSettings(
  guildId: string,
  change: Readonly<{ jobsEnabled: boolean; jobSwitchHours: number }>,
): Promise<SaveJobSettingsResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.jobsEnabled !== "boolean" ||
    !Number.isInteger(change.jobSwitchHours) ||
    change.jobSwitchHours < JOB_SWITCH_HOURS.min ||
    change.jobSwitchHours > JOB_SWITCH_HOURS.max
  ) {
    return { ok: false, error: "invalid", message: "One of the values is out of range." };
  }

  try {
    await setProgressFeatures(id, { jobsEnabled: change.jobsEnabled, jobSwitchHours: change.jobSwitchHours });

    return { ok: true };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's settings." };
    }

    if (error instanceof PanelDataError && /invalid/.test(error.message)) {
      return { ok: false, error: "invalid", message: "One of the values is out of range." };
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}
