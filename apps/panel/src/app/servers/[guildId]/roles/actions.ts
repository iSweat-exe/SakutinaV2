"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isDiscordId, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { deleteRolePanel, setRolePanel } from "@/lib/panel-db/tools/tools";
import type { RolePanelInput } from "@/lib/panel-db/tools/tools-schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Creates or updates a role panel; the bot publishes or edits its message within seconds. */
export async function saveRolePanel(guildId: string, panel: RolePanelInput): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    !(panel?.id === null || (typeof panel?.id === "string" && UUID.test(panel.id))) ||
    !isText(panel.title, 1, 80) ||
    typeof panel.description !== "string" ||
    panel.description.trim().length > 300 ||
    !isDiscordId(panel.channelId) ||
    (panel.mode !== "toggle" && panel.mode !== "single") ||
    !Array.isArray(panel.items) ||
    panel.items.length < 1 ||
    panel.items.length > 20 ||
    !panel.items.every((item) => isDiscordId(item?.roleId) && isText(item.label, 1, 40))
  ) {
    return { ok: false, error: "invalid", message: "A panel needs a title, a channel and 1 to 20 roles with a label (40 characters)." };
  }

  if (new Set(panel.items.map((item) => item.roleId)).size !== panel.items.length) {
    return { ok: false, error: "invalid", message: "Each role can appear only once in a panel." };
  }

  try {
    await setRolePanel(id, { ...panel, title: panel.title.trim(), description: panel.description.trim() });

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function removeRolePanel(guildId: string, panelId: string): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(panelId)) {
    return { ok: false, error: "invalid", message: "That panel does not exist." };
  }

  try {
    await deleteRolePanel(id, panelId);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
