import type { Guild } from "discord.js";

import { roleRefusal } from "@/discord/roles/role-safety.ts";
import type { PickRequest } from "@/domain/roles/role-menu-service.ts";

/** What a pick needs to know from Discord: the member's roles as they are now, and whether a role may still be given. */
export function pickReaders(guild: Guild, memberId: string): Pick<PickRequest, "owned" | "allowed"> {
  return {
    owned: async () => {
      const member = await guild.members.fetch({ user: memberId, force: true }).catch(() => null);

      return member ? new Set(member.roles.cache.keys()) : null;
    },
    allowed: (roleId) => {
      const role = guild.roles.cache.get(roleId);

      return role !== undefined && roleRefusal(role) === null;
    },
  };
}
