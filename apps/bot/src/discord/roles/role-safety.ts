import { PermissionFlagsBits, type GuildMember, type Role } from "discord.js";

/** A role carrying any of these is never handed out in bulk, self-assigned or given on arrival. */
export const SENSITIVE_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ManageNicknames,
  PermissionFlagsBits.ManageGuildExpressions,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MentionEveryone,
  PermissionFlagsBits.ViewAuditLog,
  PermissionFlagsBits.ViewGuildInsights,
  PermissionFlagsBits.ViewCreatorMonetizationAnalytics,
] as const;

export function isSensitiveRole(role: Role): boolean {
  return role.permissions.any(SENSITIVE_PERMISSIONS, false);
}

/**
 * Last guard before the bot adds a role by any route: a role may have been given rights since it was put in a menu, a
 * shop item, an automation or a running operation.
 */
export function neverHandedOut(role: Role): boolean {
  return role.id === role.guild.id || role.managed || isSensitiveRole(role);
}

export type RoleRefusal = "everyone" | "managed" | "sensitive" | "bot_permission" | "bot_rank" | "caller_rank";

/**
 * Why the bot will not hand this role out, or `null`. With a `caller`, they cannot give a role at or above their own
 * highest one (the server owner can).
 */
export function roleRefusal(role: Role, caller?: GuildMember | null): RoleRefusal | null {
  if (role.id === role.guild.id) return "everyone";
  if (role.managed) return "managed";
  if (isSensitiveRole(role)) return "sensitive";

  const me = role.guild.members.me;

  if (!me?.permissions.has(PermissionFlagsBits.ManageRoles)) return "bot_permission";
  if (me.roles.highest.comparePositionTo(role) <= 0) return "bot_rank";
  if (caller && caller.id !== role.guild.ownerId && caller.roles.highest.comparePositionTo(role) <= 0) return "caller_rank";

  return null;
}
