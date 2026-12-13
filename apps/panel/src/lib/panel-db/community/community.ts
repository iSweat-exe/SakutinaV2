import "server-only";
import { callGuildFunction } from "../rpc";
import {
  parseCommunity,
  type Community,
  type CountingSettings,
  type MessageLogSettings,
  type SuggestionsSettings,
  type TempVoiceSettings,
} from "./community-schema";

/**
 * Suggestions, temporary voice channels and the server log (the former message log) of one server, with the signed-in user's session. Throws
 * PanelForbiddenError / PanelDataError. Every write is checked by the database (the caller manages the server, the
 * channel is one the bot can use, an enabled tool needs its channel) and logged in the audit trail with its author;
 * each returns the whole page as it is now. The panel never sees who sent a suggestion, nor any message content.
 */
export const getCommunity = (guildId: string): Promise<Community> => callGuildFunction("panel_community", guildId, {}, parseCommunity);

export const setSuggestions = (guildId: string, change: Pick<SuggestionsSettings, "enabled" | "channelId">): Promise<Community> =>
  callGuildFunction(
    "panel_set_suggestions",
    guildId,
    { p_enabled: change.enabled, ...(change.channelId ? { p_channel_id: change.channelId } : {}) },
    parseCommunity,
  );

export const setTempVoice = (
  guildId: string,
  change: Pick<TempVoiceSettings, "enabled" | "hubChannelId" | "nameTemplate" | "userLimit">,
): Promise<Community> =>
  callGuildFunction(
    "panel_set_temp_voice",
    guildId,
    {
      p_enabled: change.enabled,
      p_name_template: change.nameTemplate,
      p_user_limit: change.userLimit,
      ...(change.hubChannelId ? { p_hub_channel_id: change.hubChannelId } : {}),
    },
    parseCommunity,
  );

export const setMessageLog = (guildId: string, change: MessageLogSettings): Promise<Community> =>
  callGuildFunction(
    "panel_set_message_log",
    guildId,
    {
      p_enabled: change.enabled,
      p_events: [...change.events],
      ...(change.channelId ? { p_channel_id: change.channelId } : {}),
    },
    parseCommunity,
  );

export const setCounting = (guildId: string, change: CountingSettings): Promise<Community> =>
  callGuildFunction(
    "panel_set_counting",
    guildId,
    { p_enabled: change.enabled, ...(change.channelId ? { p_channel_id: change.channelId } : {}) },
    parseCommunity,
  );
