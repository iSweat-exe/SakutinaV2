"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { failureOf, isDiscordId, isIdList, isText, type SaveResult } from "@/lib/panel-db/tools/save-result";
import { deleteRolePanel, postRolePanel, setAutoRoles, setRolePanel } from "@/lib/panel-db/tools/tools";
import {
  ROLE_MENU_DURATIONS,
  ROLE_MENU_EMOJIS,
  ROLE_MENU_KINDS,
  ROLE_MENU_MODES,
  type RolePanelInput,
} from "@/lib/panel-db/tools/tools-schema";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const invalid = (message: string) => ({ ok: false, error: "invalid", message }) as const;

const validMenu = (menu: RolePanelInput) =>
  (menu?.id === null || (typeof menu?.id === "string" && UUID.test(menu.id))) &&
  isText(menu.title, 1, 80) &&
  typeof menu.description === "string" &&
  menu.description.trim().length <= 300 &&
  isDiscordId(menu.channelId) &&
  ROLE_MENU_MODES.includes(menu.mode) &&
  ROLE_MENU_KINDS.includes(menu.kind) &&
  Number.isInteger(menu.maxRoles) &&
  menu.maxRoles >= 0 &&
  menu.maxRoles <= 20 &&
  Array.isArray(menu.items) &&
  menu.items.length <= 20 &&
  menu.items.every(
    (item) =>
      isDiscordId(item?.roleId) &&
      isText(item.label, 1, 40) &&
      (item.durationSeconds === null || ROLE_MENU_DURATIONS.includes(item.durationSeconds)) &&
      (item.emoji === "" || ROLE_MENU_EMOJIS.includes(item.emoji)),
  ) &&
  new Set(menu.items.map((item) => item.roleId)).size === menu.items.length;

/** Creates or updates a role menu (a new one comes back with its id); the bot updates a posted message within seconds. */
export async function saveRoleMenu(guildId: string, menu: RolePanelInput): Promise<SaveResult & Readonly<{ id?: string }>> {
  const id = guildIdOrNotFound(guildId);

  if (!validMenu(menu)) {
    return invalid("A menu needs a title, a channel and at most 20 different roles.");
  }

  try {
    const saved = await setRolePanel(id, { ...menu, title: menu.title.trim(), description: menu.description.trim() });

    // The list is ordered by creation: a new menu is its last entry.
    return { ok: true, id: menu.id ?? saved.panels.at(-1)?.id };
  } catch (error) {
    return failureOf(error);
  }
}

export async function postRoleMenu(guildId: string, menuId: string): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(menuId)) {
    return invalid("That menu does not exist.");
  }

  try {
    await postRolePanel(id, menuId);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function removeRoleMenu(guildId: string, menuId: string): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!UUID.test(menuId)) {
    return invalid("That menu does not exist.");
  }

  try {
    await deleteRolePanel(id, menuId);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}

export async function saveArrivalRoles(guildId: string, roleIds: readonly string[]): Promise<SaveResult> {
  const id = guildIdOrNotFound(guildId);

  if (!isIdList(roleIds, 5)) {
    return invalid("Five roles at most can be given on arrival.");
  }

  try {
    await setAutoRoles(id, roleIds);

    return { ok: true };
  } catch (error) {
    return failureOf(error);
  }
}
