export type AuditAction =
  | "member.joined"
  | "invite.attributed"
  | "moderation.warn"
  | "moderation.unwarn"
  | "moderation.timeout"
  | "moderation.untimeout"
  | "moderation.kick"
  | "moderation.ban"
  | "sanction.scheduled"
  | "sanction.cancelled"
  | "moderation.unban"
  | "moderation.purge"
  | "roles.given"
  | "roles.mass_started"
  | "roles.mass_cancelled"
  | "automod.delete"
  | "automod.timeout"
  | "profile.viewed"
  | "profile.compared"
  | "profile.searched"
  | "antiraid.started"
  | "antiraid.ended"
  | "antiraid.quarantine"
  | "antiraid.kick"
  | "antiraid.ban"
  | "verification.passed"
  | "verification.flagged"
  | "verification.role_failed"
  | "settings.alerts"
  | "settings.antinuke"
  | "antinuke.requested"
  | "antinuke.stopped"
  | "antinuke.restored"
  | "shop.item.created"
  | "shop.item.updated"
  | "shop.item.archived"
  | "shop.stock"
  | "shop.give"
  | "shop.take"
  | "automation.log"
  | "automation.reward";

export type AuditEvent = Readonly<{
  id: string;
  action: AuditAction;
  guildId: string;
  occurredAt: Date;
  actorId: string | null;
  targetId: string | null;
  metadata: Readonly<Record<string, string | number | boolean | null>>;
}>;

/** Persistance des événements de sécurité et d'administration. */
export interface AuditLog {
  append(event: AuditEvent): Promise<void>;
  listForGuild(guildId: string, limit: number): Promise<readonly AuditEvent[]>;
  /** Supprime les événements strictement antérieurs à `before`. */
  purgeBefore(before: Date): Promise<number>;
}
