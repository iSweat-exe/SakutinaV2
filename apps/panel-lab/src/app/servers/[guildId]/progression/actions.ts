"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { setProgress } from "@/lib/panel-db/progress/progress";
import { PROGRESS_LIMITS, type Progress, type ProgressSettings } from "@/lib/panel-db/progress/progress-schema";

export type SaveProgressResult =
  | Readonly<{ ok: true; data: Progress }>
  | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

const inRange = (value: unknown, limit: Readonly<{ min: number; max: number }>) =>
  typeof value === "number" && Number.isInteger(value) && value >= limit.min && value <= limit.max;

/** Saves the XP and level settings of a server. The database decides who may; this refuses malformed input early. */
export async function saveProgress(guildId: string, change: ProgressSettings): Promise<SaveProgressResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.enabled !== "boolean" ||
    typeof change.announceLevelUp !== "boolean" ||
    !inRange(change.messageXp, PROGRESS_LIMITS.messageXp) ||
    !inRange(change.messageCooldownSeconds, PROGRESS_LIMITS.messageCooldownSeconds) ||
    !inRange(change.voiceXp, PROGRESS_LIMITS.voiceXp) ||
    !inRange(change.reactionXp, PROGRESS_LIMITS.reactionXp) ||
    !inRange(change.decayPercent, PROGRESS_LIMITS.decayPercent) ||
    !inRange(change.dailyXpCap, PROGRESS_LIMITS.dailyXpCap) ||
    !inRange(change.levelRewardBp, PROGRESS_LIMITS.levelRewardBp) ||
    !inRange(change.levelRewardMin, PROGRESS_LIMITS.levelRewardMin) ||
    !inRange(change.levelRewardMax, PROGRESS_LIMITS.levelRewardMax) ||
    !inRange(change.rewardBudgetPermille, PROGRESS_LIMITS.rewardBudgetPermille)
  ) {
    return { ok: false, error: "invalid", message: "One of the values is out of range." };
  }

  if (change.levelRewardMax < change.levelRewardMin) {
    return { ok: false, error: "invalid", message: "The maximum level reward cannot be below the minimum." };
  }

  try {
    return { ok: true, data: await setProgress(id, change) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's progression." };
    }

    if (error instanceof PanelDataError && /invalid/.test(error.message)) {
      return { ok: false, error: "invalid", message: "One of the values is out of range." };
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}
