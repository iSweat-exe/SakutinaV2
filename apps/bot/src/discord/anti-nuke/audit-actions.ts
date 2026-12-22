import { AuditLogEvent, type Guild, type GuildAuditLogsEntry } from "discord.js";

import { isDangerous } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import type { ActionKind, NukeAction, Trigger } from "@/domain/anti-nuke/anti-nuke-types.ts";

type Change = Readonly<{ key: string; old?: unknown; new?: unknown }>;

const bits = (value: unknown): bigint => (typeof value === "string" && /^\d+$/.test(value) ? BigInt(value) : 0n);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/**
 * Traduit une entrée du journal d'audit de Discord en actions à compter. La plupart des entrées ne concernent pas
 * l'anti-nuke : la liste est alors vide.
 */
export async function actionsOf(guild: Guild, entry: GuildAuditLogsEntry): Promise<readonly NukeAction[]> {
  const targetId = entry.targetId;
  const at = new Date(entry.createdTimestamp);
  const changes = (entry.changes ?? []) as readonly Change[];
  const change = (key: string) => changes.find((item) => item.key === key);
  const name = text(change("name")?.old ?? change("name")?.new);
  const action = (kind: ActionKind, trigger: Trigger | null, extra: Partial<NukeAction> = {}): NukeAction => ({
    kind,
    trigger,
    targetId: targetId ?? "",
    memberId: null,
    name,
    weight: 1,
    at,
    ...extra,
  });

  if (entry.action === AuditLogEvent.MemberPrune) {
    const removed = (entry.extra as Readonly<{ removed?: number }> | null)?.removed ?? 0;

    return removed > 0 ? [action("member_prune", "members", { targetId: `prune:${entry.id}`, weight: removed })] : [];
  }

  if (!targetId) {
    return [];
  }

  switch (entry.action) {
    case AuditLogEvent.ChannelDelete:
      return [action("channel_delete", "channels_deleted")];
    case AuditLogEvent.ChannelCreate:
      return [action("channel_create", "channels_created")];
    case AuditLogEvent.RoleDelete:
      return [action("role_delete", "roles_deleted")];
    case AuditLogEvent.RoleCreate: {
      const permissions = change("permissions")?.new ?? guild.roles.cache.get(targetId)?.permissions.bitfield.toString();

      return [action("role_create", isDangerous(bits(permissions)) ? "roles_granted" : null)];
    }
    case AuditLogEvent.RoleUpdate: {
      const permissions = change("permissions");

      return permissions && isDangerous(bits(permissions.new) & ~bits(permissions.old))
        ? [action("role_permissions", "roles_granted", { name: guild.roles.cache.get(targetId)?.name ?? name })]
        : [];
    }
    case AuditLogEvent.MemberRoleUpdate: {
      const added = change("$add")?.new;

      if (!Array.isArray(added)) {
        return [];
      }

      return (added as readonly Readonly<{ id?: string; name?: string }>[]).flatMap((role) => {
        const known = role.id ? guild.roles.cache.get(role.id) : undefined;

        return role.id && known && isDangerous(known.permissions.bitfield)
          ? [action("role_grant", "roles_granted", { targetId: role.id, memberId: targetId, name: role.name ?? known.name })]
          : [];
      });
    }
    case AuditLogEvent.MemberBanAdd:
      return [action("member_ban", "members", { memberId: targetId })];
    case AuditLogEvent.MemberKick:
      return [action("member_kick", "members", { memberId: targetId })];
    case AuditLogEvent.WebhookCreate:
      return [action("webhook_create", "webhooks")];
    case AuditLogEvent.BotAdd: {
      const added = await guild.members.fetch(targetId).catch(() => null);
      // Unknown rights count: better to stop one inviter too many than to let an administrator bot in unnoticed.
      const dangerous = added ? isDangerous(added.permissions.bitfield) : true;

      return [action("bot_add", dangerous ? "bots" : null, { memberId: targetId, name: added?.user.username ?? name })];
    }
    default:
      return [];
  }
}
