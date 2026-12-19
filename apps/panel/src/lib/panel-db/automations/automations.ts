import "server-only";
import type { Graph } from "@/lib/automation/graph";
import { callGuildFunction } from "../rpc";
import { parseAutomations, type Automations } from "./automations-schema";

/**
 * The automations of one server, with the signed-in user's session. Throws PanelForbiddenError / PanelDataError. Every write is
 * validated by the database (the caller manages the server, every channel and role is one the bot knows, the whole graph is
 * checked) and logged in the audit trail with its author; each returns the page as it is now. Reads cookies: call them behind
 * <Suspense>.
 */
export const getAutomations = (guildId: string): Promise<Automations> =>
  callGuildFunction("panel_automations", guildId, {}, parseAutomations);

/** Creates (no id) or replaces an automation. Replacing a graph drops the runs that were waiting on the old one. */
export const setAutomation = (
  guildId: string,
  item: Readonly<{ id: string | null; name: string; enabled: boolean; graph: Graph }>,
): Promise<Automations> =>
  callGuildFunction(
    "panel_set_automation",
    guildId,
    { p_item: { ...(item.id ? { id: item.id } : {}), name: item.name, enabled: item.enabled, graph: item.graph } },
    parseAutomations,
  );

export const toggleAutomation = (guildId: string, id: string, enabled: boolean): Promise<Automations> =>
  callGuildFunction("panel_toggle_automation", guildId, { p_id: id, p_enabled: enabled }, parseAutomations);

export const deleteAutomation = (guildId: string, id: string): Promise<Automations> =>
  callGuildFunction("panel_delete_automation", guildId, { p_id: id }, parseAutomations);
