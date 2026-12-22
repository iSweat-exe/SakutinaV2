import "server-only";
import { parseAntiNuke, parseRequest, toArguments, type AntiNuke, type RequestAction, type SettingsPatch } from "./anti-nuke-schema";
import { callGuildFunction } from "../rpc";

/** One server's Anti-Nuke settings, snapshot and incidents. Throws PanelForbiddenError / PanelDataError. */
export function getAntiNuke(guildId: string): Promise<AntiNuke> {
  return callGuildFunction("panel_anti_nuke", guildId, {}, parseAntiNuke);
}

/** Changes only the given settings. The database refuses anyone but the server owner, validates and logs the change. */
export function setAntiNuke(guildId: string, patch: SettingsPatch): Promise<AntiNuke> {
  return callGuildFunction("panel_set_anti_nuke", guildId, { p_settings: toArguments(patch) }, parseAntiNuke);
}

/** Asks the bot to photograph the server, or to restore it from the last snapshot. Server owner only. */
export function requestAntiNuke(guildId: string, action: RequestAction): Promise<"pending"> {
  return callGuildFunction("panel_request_anti_nuke", guildId, { p_action: action }, parseRequest);
}
