import type { Client } from "discord.js";

import type { RoleContext } from "@/discord/handler-context.ts";
import { createRoleDirectory } from "@/discord/roles/role-directory.ts";
import { createMemberRolePort } from "@/discord/roles/role-gateway.ts";
import { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import { RoleMenuService } from "@/domain/roles/role-menu-service.ts";
import { RoleJobService } from "@/domain/roles/role-job-service.ts";
import type { Storage } from "../storage.ts";

/** Rôles temporaires (`/role`, menus, boutique) et attributions de masse. */
export function composeRoles(storage: Storage, client: Client): RoleContext {
  const roleGrantService = new RoleGrantService(storage.roleGrantStore, createMemberRolePort(client));

  return {
    roleGrantService,
    roleMenuService: new RoleMenuService(roleGrantService, storage.toolsStore),
    roleJobService: new RoleJobService(storage.roleJobStore, roleGrantService, createRoleDirectory(client)),
  };
}
