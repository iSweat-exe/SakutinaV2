"use server";

import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { AREAS } from "@/lib/panel-db/permissions/areas";
import { setSupremePermissions } from "@/lib/panel-db/permissions/permissions";
import type { SupremePermissions } from "@/lib/panel-db/permissions/permissions-schema";

export type PermissionsActionResult =
  Readonly<{ ok: true; data: SupremePermissions }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable" }>;

const DISCORD_ID = /^\d{5,25}$/;
const VALID = new Set<string>(AREAS.flatMap((area) => [area, `${area}.manage`]));

/**
 * Sets one administrator's permissions on one server; `null` gives the complete access back. Only the panel's supreme
 * administrator may: the database refuses anyone else, validates every entry and journals the change with its author.
 */
export async function saveAdminPermissions(
  guildId: string,
  discordId: string,
  permissions: ReadonlyArray<string> | null,
): Promise<PermissionsActionResult> {
  if (
    typeof guildId !== "string" ||
    !DISCORD_ID.test(guildId) ||
    typeof discordId !== "string" ||
    !DISCORD_ID.test(discordId) ||
    (permissions !== null && (!Array.isArray(permissions) || !permissions.every((entry) => VALID.has(entry))))
  ) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, data: await setSupremePermissions(guildId, discordId, permissions) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden" };
    }

    return {
      ok: false,
      error: error instanceof PanelDataError && /invalid|unknown|not an administrator/.test(error.message) ? "invalid" : "unavailable",
    };
  }
}
