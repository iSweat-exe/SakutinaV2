import { DiscordAPIError, RESTJSONErrorCodes, type Client, type GuildMember } from "discord.js";

import { isSensitiveRole, neverHandedOut } from "@/discord/roles/role-safety.ts";
import type { MemberRolePort, RoleChange } from "@/domain/roles/role-types.ts";
import type { ShopRoles } from "@/domain/shop/shop-roles.ts";

const GONE = new Set<number>([RESTJSONErrorCodes.UnknownMember, RESTJSONErrorCodes.UnknownRole, RESTJSONErrorCodes.UnknownUser]);

const isGone = (error: unknown) => error instanceof DiscordAPIError && GONE.has(Number(error.code));

/**
 * Temporary roles, menus, shop and `/role` change Discord roles through this port. Until the client is ready, or when a
 * server is not (or no longer) visible, the answer is `failed`, never `gone`: a planned removal must not be dropped
 * because the bot could not look.
 */
export function createMemberRolePort(client: Client): MemberRolePort {
  async function change(guildId: string, memberId: string, roleId: string, apply: (member: GuildMember) => Promise<unknown>) {
    const guild = client.isReady() ? client.guilds.cache.get(guildId) : undefined;

    if (!guild || guild.available === false) {
      return "failed" as const;
    }

    if (!guild.roles.cache.has(roleId)) {
      return "gone" as const;
    }

    try {
      await apply(await guild.members.fetch(memberId));

      return "ok" as const;
    } catch (error) {
      return isGone(error) ? ("gone" as const) : ("failed" as const);
    }
  }

  return {
    async holds(guildId, memberId, roleId, { fresh = false } = {}) {
      const guild = client.guilds.cache.get(guildId);

      if (!guild) {
        return null;
      }

      try {
        const member = await guild.members.fetch({ user: memberId, force: fresh });

        return member.roles.cache.has(roleId);
      } catch (error) {
        if (isGone(error)) {
          return null;
        }

        throw error;
      }
    },

    add: async (guildId, memberId, roleId, reason): Promise<RoleChange> => {
      const role = client.guilds.cache.get(guildId)?.roles.cache.get(roleId);

      if (role && neverHandedOut(role)) {
        return "failed";
      }

      return change(guildId, memberId, roleId, (member) => member.roles.add(roleId, reason));
    },

    remove: (guildId, memberId, roleId, reason): Promise<RoleChange> =>
      change(guildId, memberId, roleId, (member) => member.roles.remove(roleId, reason)),
  };
}

/** Can the bot give this role for a shop item? */
export function createShopRoleCheck(client: Client): ShopRoles["check"] {
  return async (guildId, roleId) => {
    const guild = client.guilds.cache.get(guildId);
    const role = guild ? await guild.roles.fetch(roleId).catch(() => null) : null;
    const me = guild?.members.me;

    if (!guild || !role || role.managed || role.id === guild.id) {
      return "missing";
    }

    if (isSensitiveRole(role)) {
      return "sensitive";
    }

    // Le bot ne peut donner qu'un rôle placé sous son plus haut rôle, et seulement s'il peut gérer les rôles.
    return me && me.permissions.has("ManageRoles") && me.roles.highest.comparePositionTo(role) > 0 ? "ok" : "too_high";
  };
}
