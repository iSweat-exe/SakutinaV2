import "server-only";
import {
  parseMemberHistory,
  parsePhaethonTrust,
  parseProfileMix,
  type MemberHistory,
  type PhaethonTrust,
  type ProfileMix,
} from "./phaethon-trust-schema";
import { callGuildFunction } from "../rpc";

/** The members whose reliability score is below `below` (25 by default), least reliable first. */
export function getPhaethonTrust(guildId: string, below = 25): Promise<PhaethonTrust> {
  return callGuildFunction("panel_phaethon_trust", guildId, { p_below: below }, parsePhaethonTrust);
}

/** The identity history and profile-picture thumbnails kept for one member. */
export function getMemberHistory(guildId: string, memberId: string): Promise<MemberHistory> {
  return callGuildFunction("panel_phaethon_member_history", guildId, { p_member_id: memberId }, parseMemberHistory);
}

/** How many members have each behavioural profile, with the surest few of each. */
export function getProfileMix(guildId: string): Promise<ProfileMix> {
  return callGuildFunction("panel_phaethon_profiles", guildId, {}, parseProfileMix);
}
