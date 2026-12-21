import "server-only";
import { parseVerification, type GateInput, type Verification } from "./verification-schema";
import { callGuildFunction } from "../rpc";

/** One server's verification gates and the latest verifications. Throws PanelForbiddenError / PanelDataError. */
export function getVerification(guildId: string): Promise<Verification> {
  return callGuildFunction("panel_verification", guildId, {}, parseVerification);
}

/** Closes or reopens a gate (its button stops working at once). Logged under the caller's name by the database. */
export function setVerificationGate(guildId: string, gateId: string, enabled: boolean): Promise<Verification> {
  return callGuildFunction("panel_set_verification_gate", guildId, { p_gate_id: gateId, p_enabled: enabled }, parseVerification);
}

/** Asks for a new gate. The database checks the channel and the role (one the bot can give) and logs it; the bot then posts the message. */
export function createVerificationGate(guildId: string, gate: GateInput): Promise<Verification> {
  return callGuildFunction(
    "panel_create_verification_gate",
    guildId,
    { p_gate: { title: gate.title, button_label: gate.buttonLabel, channel_id: gate.channelId, role_id: gate.roleId } },
    parseVerification,
  );
}
