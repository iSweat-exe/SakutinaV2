"use server";

import type { Graph } from "@/lib/automation/graph";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { deleteAutomation, setAutomation, toggleAutomation } from "@/lib/panel-db/automations/automations";
import { parseGraph } from "@/lib/panel-db/automations/automations-schema";
import { failureOf, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Creates or replaces an automation. The database validates everything (limits, channels, roles, links, cycles, delays) and logs
 * the change with its author; this only refuses what cannot even be read as an automation.
 */
export async function saveAutomation(
  guildId: string,
  item: Readonly<{ id: string | null; name: string; enabled: boolean; graph: Graph }>,
): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);
  const graph = parseGraph(item?.graph);

  if (
    !(item?.id === null || (typeof item?.id === "string" && UUID.test(item.id))) ||
    !isText(item.name, 1, 60) ||
    typeof item.enabled !== "boolean" ||
    !graph
  ) {
    return { ok: false, error: "invalid", message: "The automation needs a name (60 characters) and a readable flow." };
  }

  try {
    await setAutomation(id, { id: item.id, name: item.name.trim(), enabled: item.enabled, graph });

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function switchAutomation(guildId: string, automationId: string, enabled: boolean): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(automationId) || typeof enabled !== "boolean") {
    return { ok: false, error: "invalid", message: "That automation does not exist." };
  }

  try {
    await toggleAutomation(id, automationId, enabled);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function removeAutomation(guildId: string, automationId: string): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(automationId)) {
    return { ok: false, error: "invalid", message: "That automation does not exist." };
  }

  try {
    await deleteAutomation(id, automationId);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
