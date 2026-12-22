import type { Client, Guild } from "discord.js";

import { roleRefusal } from "@/discord/roles/role-safety.ts";
import type { DirectoryMember, RoleDirectory } from "@/domain/roles/role-types.ts";

/** What a mass operation reads from Discord. Members are listed by pages, so a large server never sits in one answer. */
export function createRoleDirectory(client: Client): RoleDirectory {
  const guildOf = (guildId: string): Guild | undefined => client.guilds.cache.get(guildId);
  const roleOf = async (guild: Guild, roleId: string) => guild.roles.cache.get(roleId) ?? null;

  return {
    async problem(guildId, roleId) {
      const guild = guildOf(guildId);

      if (!guild) {
        return "missing_role";
      }

      // An outage is not a deleted role: the operation waits.
      if (guild.available === false) {
        return null;
      }

      const role = await roleOf(guild, roleId);

      if (!role) {
        return "missing_role";
      }

      return roleRefusal(role) ? "unsafe_role" : null;
    },

    async roleExists(guildId, roleId) {
      const guild = guildOf(guildId);

      return guild?.available === false || (guild ? (await roleOf(guild, roleId)) !== null : false);
    },

    async page(guildId, after, limit) {
      const guild = guildOf(guildId);

      if (!guild || guild.available === false) {
        return null;
      }

      const members = await guild.members.list({ limit, ...(after ? { after } : {}) }).catch(() => null);

      if (!members) {
        return null;
      }

      return [...members.values()]
        .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
        .map((member): DirectoryMember => ({ id: member.id, bot: member.user.bot, roleIds: [...member.roles.cache.keys()] }));
    },

    async count(guildId, sourceRoleId, includeBots) {
      const members = guildOf(guildId)?.members.cache;

      return members
        ? [...members.values()].filter(
            (member) => (includeBots || !member.user.bot) && (sourceRoleId === null || member.roles.cache.has(sourceRoleId)),
          ).length
        : 0;
    },
  };
}
