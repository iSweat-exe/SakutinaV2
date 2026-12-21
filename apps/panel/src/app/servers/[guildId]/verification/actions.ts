"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { createVerificationGate, setVerificationGate } from "@/lib/panel-db/verification/verification";
import { validGate, type GateInput, type Verification } from "@/lib/panel-db/verification/verification-schema";

export type ActionError = "forbidden" | "invalid" | "unavailable";
export type GateResult = Readonly<{ ok: true; verification: Verification }> | Readonly<{ ok: false; error: ActionError }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Closes or reopens a gate. Runs with the signed-in user's session: the database decides whether they manage this server,
 * refuses a gate of another server and logs the change; this only refuses malformed input early.
 */
export async function setGateEnabled(guildId: string, gateId: string, enabled: boolean): Promise<GateResult> {
  const id = guildIdOrNotFound(guildId);

  if (typeof gateId !== "string" || !UUID.test(gateId) || typeof enabled !== "boolean") {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, verification: await setVerificationGate(id, gateId, enabled) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden" };
    }

    return { ok: false, error: error instanceof PanelDataError && /invalid/.test(error.message) ? "invalid" : "unavailable" };
  }
}

/**
 * Asks the bot to post a new gate in a channel. The database refuses a channel or a role it does not know (or one the bot
 * cannot give) and a tenth open gate; this only refuses malformed input early.
 */
export async function createGate(guildId: string, input: GateInput): Promise<GateResult> {
  const id = guildIdOrNotFound(guildId);

  if (!validGate(input)) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, verification: await createVerificationGate(id, input) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden" };
    }

    return { ok: false, error: error instanceof PanelDataError && /invalid|too many/.test(error.message) ? "invalid" : "unavailable" };
  }
}
