import "server-only";
import { parseMemberHistory, parsePhaethonTrust, type MemberHistory, type PhaethonTrust } from "./phaethon-trust-schema";
import { callGuildFunction } from "../rpc";

/** The members whose reliability score is below `below` (25 by default), least reliable first. */
export function getPhaethonTrust(guildId: string, below = 25): Promise<PhaethonTrust> {
  return callGuildFunction("panel_phaethon_trust", guildId, { p_below: below }, parsePhaethonTrust);
}

/** The identity history and profile-picture thumbnails kept for one member. */
export function getMemberHistory(guildId: string, memberId: string): Promise<MemberHistory> {
  return callGuildFunction("panel_phaethon_member_history", guildId, { p_member_id: memberId }, parseMemberHistory);
}
