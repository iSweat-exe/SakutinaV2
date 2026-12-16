import "server-only";
import { cache } from "react";
import { callGuildFunction, callPanelFunction } from "../rpc";
import { parsePermissions, parseSupremePermissions, type Permissions, type SupremePermissions } from "./permissions-schema";

/**
 * What the signed-in administrator may do in each area of one server, from `panel_permissions`. Cached for the request:
 * the menu, the top bar and the page lock all ask for it. Throws PanelForbiddenError / PanelDataError.
 */
export const getPermissions = cache((guildId: string): Promise<Permissions> =>
  callGuildFunction("panel_permissions", guildId, {}, parsePermissions),
);

/** Whether the signed-in user is the panel's supreme administrator (`panel_is_supreme`). Never throws. */
export async function getIsSupreme(): Promise<boolean> {
  try {
    return await callPanelFunction("panel_is_supreme", {}, (value) => (typeof value === "boolean" ? value : null));
  } catch {
    return false;
  }
}

/** The servers and, for the chosen one, its administrators with their permissions (supreme administrator only). */
export const getSupremePermissions = (guildId: string | null): Promise<SupremePermissions> =>
  callPanelFunction("panel_supreme_permissions", guildId ? { p_guild_id: guildId } : {}, parseSupremePermissions);

/**
 * Sets one administrator's permissions on a server (supreme administrator only). `null` gives the complete access back.
 * Returns the updated list.
 */
export const setSupremePermissions = (
  guildId: string,
  discordId: string,
  permissions: ReadonlyArray<string> | null,
): Promise<SupremePermissions> =>
  callPanelFunction(
    "panel_supreme_set_permissions",
    permissions === null
      ? { p_guild_id: guildId, p_discord_id: discordId }
      : { p_guild_id: guildId, p_discord_id: discordId, p_permissions: permissions },
    parseSupremePermissions,
  );
