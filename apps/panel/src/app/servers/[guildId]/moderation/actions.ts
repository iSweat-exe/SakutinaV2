"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { cancelScheduledSanction, revokeSanction, scheduleSanction, setAutomod } from "@/lib/panel-db/moderation/moderation";
import {
  AUTOMOD_LIMITS,
  SANCTION_LIMITS,
  type Automod,
  type NewSanction,
  type SanctionKind,
} from "@/lib/panel-db/moderation/moderation-schema";
import { findMembers } from "@/lib/panel-db/treasury/treasury";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";

export type ActionError = "forbidden" | "invalid" | "unavailable";
export type SaveAutomodResult = Readonly<{ ok: true; automod: Automod }> | Readonly<{ ok: false; error: ActionError }>;
export type RevokeResult = Readonly<{ ok: true; status: "done" | "pending" }> | Readonly<{ ok: false; error: ActionError }>;

function failure(error: unknown): { ok: false; error: ActionError } {
  if (error instanceof PanelForbiddenError) {
    return { ok: false, error: "forbidden" };
  }

  return { ok: false, error: error instanceof PanelDataError && /invalid/.test(error.message) ? "invalid" : "unavailable" };
}

/** Saves part of the auto-moderation. The database decides who may; this only refuses malformed input early. */
export async function saveAutomod(guildId: string, patch: Partial<Automod>): Promise<SaveAutomodResult> {
  const id = guildIdOrNotFound(guildId);
  const flags = [patch.spam, patch.links, patch.words, patch.mentions];
  const words = patch.bannedWords;

  if (
    flags.some((flag) => flag !== undefined && typeof flag !== "boolean") ||
    (patch.muteMinutes !== undefined &&
      !(
        Number.isInteger(patch.muteMinutes) &&
        patch.muteMinutes >= AUTOMOD_LIMITS.muteMinutes.min &&
        patch.muteMinutes <= AUTOMOD_LIMITS.muteMinutes.max
      )) ||
    (words !== undefined &&
      (!Array.isArray(words) ||
        words.length > AUTOMOD_LIMITS.bannedWords.count ||
        words.some((word) => typeof word !== "string" || word.length > AUTOMOD_LIMITS.bannedWords.length)))
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, automod: await setAutomod(id, patch) };
  } catch (error) {
    return failure(error);
  }
}

/** Lifts a sanction: a warning at once, a mute or ban by asking the bot. */
export async function revoke(guildId: string, kind: SanctionKind, sanctionId: number): Promise<RevokeResult> {
  const id = guildIdOrNotFound(guildId);

  if ((kind !== "mute" && kind !== "ban" && kind !== "warn") || !Number.isInteger(sanctionId) || sanctionId < 1) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, status: await revokeSanction(id, kind, sanctionId) };
  } catch (error) {
    return failure(error);
  }
}

/** Members matching what was typed (two letters at least). No result is the same as a failed search. */
export async function searchMembers(guildId: string, query: string): Promise<MemberHit[]> {
  const id = guildIdOrNotFound(guildId);
  const text = typeof query === "string" ? query.trim().slice(0, 40) : "";

  return text.length < 2 ? [] : findMembers(id, text).catch(() => []);
}

export type ScheduleResult = Readonly<{ ok: true; id: number }> | Readonly<{ ok: false; error: ActionError }>;

/** Asks the bot to mute or ban, now or later; the database checks the values and the bot checks the hierarchy. */
export async function schedule(guildId: string, sanction: NewSanction): Promise<ScheduleResult> {
  const id = guildIdOrNotFound(guildId);
  const { kind, memberId, durationSeconds, startsAt, reason } = sanction;
  const limits = kind === "mute" ? SANCTION_LIMITS.muteSeconds : SANCTION_LIMITS.banSeconds;
  const durationOk =
    durationSeconds === null
      ? kind === "ban"
      : Number.isInteger(durationSeconds) && durationSeconds >= limits.min && durationSeconds <= limits.max;

  if (
    (kind !== "mute" && kind !== "ban") ||
    typeof memberId !== "string" ||
    !/^\d{5,25}$/.test(memberId) ||
    !durationOk ||
    (startsAt !== null && (typeof startsAt !== "string" || Number.isNaN(Date.parse(startsAt)))) ||
    typeof reason !== "string" ||
    reason.trim().length === 0 ||
    reason.trim().length > SANCTION_LIMITS.reason
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, id: await scheduleSanction(id, { kind, memberId, durationSeconds, startsAt, reason: reason.trim() }) };
  } catch (error) {
    return failure(error);
  }
}

/** Cancels a sanction that has not started, or clears a failed one from the list. */
export async function cancelScheduled(guildId: string, sanctionId: number): Promise<Readonly<{ ok: boolean; error?: ActionError }>> {
  const id = guildIdOrNotFound(guildId);

  if (!Number.isInteger(sanctionId) || sanctionId < 1) {
    return { ok: false, error: "invalid" };
  }

  try {
    await cancelScheduledSanction(id, sanctionId);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
