import { DiscordAPIError, RESTJSONErrorCodes, type Client } from "discord.js";

import type { RoleGateway } from "@/domain/shop/shop-service.ts";

const GONE = new Set<number>([RESTJSONErrorCodes.UnknownMember, RESTJSONErrorCodes.UnknownRole, RESTJSONErrorCodes.UnknownGuild]);

/** La boutique donne et retire les rôles par ce port : la seule partie qui parle à Discord. */
export function createRoleGateway(client: Client): RoleGateway {
  return {
    async check(guildId, roleId) {
      const guild = client.guilds.cache.get(guildId);
      const role = guild ? await guild.roles.fetch(roleId).catch(() => null) : null;
      const me = guild?.members.me;

      if (!guild || !role || role.managed || role.id === guild.id) {
        return "missing";
      }

      // Le bot ne peut donner qu'un rôle placé sous son plus haut rôle, et seulement s'il peut gérer les rôles.
      return me && me.permissions.has("ManageRoles") && me.roles.highest.comparePositionTo(role) > 0 ? "ok" : "too_high";
    },

    async add(guildId, memberId, roleId, reason) {
      try {
        const guild = client.guilds.cache.get(guildId);
        const member = guild ? await guild.members.fetch(memberId) : null;

        if (!member) {
          return false;
        }

        await member.roles.add(roleId, reason);

        return true;
      } catch {
        return false;
      }
    },

    async remove(guildId, memberId, roleId, reason) {
      const guild = client.guilds.cache.get(guildId);

      if (!guild) {
        return "gone";
      }

      try {
        const member = await guild.members.fetch(memberId);

        await member.roles.remove(roleId, reason);

        return "ok";
      } catch (error) {
        return error instanceof DiscordAPIError && GONE.has(Number(error.code)) ? "gone" : "failed";
      }
    },
  };
}
