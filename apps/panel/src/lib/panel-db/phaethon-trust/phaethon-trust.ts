import "server-only";
import { parsePhaethonTrust, type PhaethonTrust } from "./phaethon-trust-schema";
import { callGuildFunction } from "../rpc";

/** The members whose reliability score is below `below` (25 by default), least reliable first. */
export function getPhaethonTrust(guildId: string, below = 25): Promise<PhaethonTrust> {
  return callGuildFunction("panel_phaethon_trust", guildId, { p_below: below }, parsePhaethonTrust);
}
