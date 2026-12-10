import "server-only";
import { parseNasdaq, type Nasdaq } from "./nasdaq-schema";
import { callGuildFunction } from "../rpc";

/** The Nasdaq-100 share of one server (read-only), with the signed-in user's session. */
export function getNasdaq(guildId: string): Promise<Nasdaq> {
  return callGuildFunction("panel_nasdaq", guildId, {}, parseNasdaq);
}
