import "server-only";
import { parseVerification, type Verification } from "./verification-schema";
import { callGuildFunction } from "../rpc";

/** One server's verification gates and the latest verifications. Throws PanelForbiddenError / PanelDataError. */
export function getVerification(guildId: string): Promise<Verification> {
  return callGuildFunction("panel_verification", guildId, {}, parseVerification);
}

/** Closes or reopens a gate (its button stops working at once). Logged under the caller's name by the database. */
export function setVerificationGate(guildId: string, gateId: string, enabled: boolean): Promise<Verification> {
  return callGuildFunction("panel_set_verification_gate", guildId, { p_gate_id: gateId, p_enabled: enabled }, parseVerification);
}
