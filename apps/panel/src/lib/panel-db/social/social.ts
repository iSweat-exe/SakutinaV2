import "server-only";
import { callGuildFunction } from "../rpc";
import {
  parseSocial,
  parseSocialMembers,
  type Social,
  type SocialActionName,
  type SocialMemberHit,
  type SocialSettings,
} from "./social-schema";

/**
 * The social module of one server (interactions, GIF, counters), with the signed-in user's session. Throws
 * PanelForbiddenError / PanelDataError. Every write below is checked by the database (the caller manages the server,
 * every value is in range, an invalid one raises "invalid …") and logged in the audit trail with its author; each
 * returns the module as it is now. Marriages are global and are not reachable from here.
 */
export const getSocial = (guildId: string): Promise<Social> => callGuildFunction("panel_social", guildId, {}, parseSocial);

export const searchSocialMembers = (guildId: string, query: string): Promise<SocialMemberHit[]> =>
  callGuildFunction("panel_social_members", guildId, { p_query: query }, parseSocialMembers);

export const setSocialSettings = (guildId: string, change: Partial<SocialSettings>): Promise<Social> =>
  callGuildFunction(
    "panel_set_social_settings",
    guildId,
    {
      ...(change.enabled !== undefined ? { p_enabled: change.enabled } : {}),
      ...(change.marriageEnabled !== undefined ? { p_marriage_enabled: change.marriageEnabled } : {}),
      ...(change.customGifsOnly !== undefined ? { p_custom_gifs_only: change.customGifsOnly } : {}),
    },
    parseSocial,
  );

/** Opens or closes one `/interact` action. */
export const setSocialAction = (guildId: string, action: SocialActionName, enabled: boolean): Promise<Social> =>
  callGuildFunction("panel_set_social_action", guildId, { p_action: action, p_enabled: enabled }, parseSocial);

/** Adds a GIF to an action. */
export const addSocialGif = (guildId: string, action: SocialActionName, url: string): Promise<Social> =>
  callGuildFunction("panel_set_social_gif", guildId, { p_action: action, p_url: url }, parseSocial);

/** Removes a GIF the server added. */
export const removeSocialGif = (guildId: string, gifId: string): Promise<Social> =>
  callGuildFunction("panel_set_social_gif", guildId, { p_gif_id: gifId, p_delete: true }, parseSocial);

/** Resets counters: one member's, one action's, both, or (neither given) the whole server's. */
export const resetSocialCounts = (guildId: string, scope: Readonly<{ memberId?: string; action?: SocialActionName }>): Promise<Social> =>
  callGuildFunction(
    "panel_reset_social_counts",
    guildId,
    {
      ...(scope.memberId ? { p_member_id: scope.memberId } : {}),
      ...(scope.action ? { p_action: scope.action } : {}),
    },
    parseSocial,
  );
