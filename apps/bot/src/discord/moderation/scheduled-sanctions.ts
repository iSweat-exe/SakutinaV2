import { PermissionFlagsBits, type Client, type Guild, type GuildMember } from "discord.js";

import { notifyMember, partyOf } from "@/discord/commands/moderation/shared.ts";
import { discordTime } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { ALREADY_GONE } from "@/discord/moderation/panel-commands.ts";
import { roleOfMember } from "@/discord/permissions.ts";
import type { AuditAction, AuditLog } from "@/domain/audit/audit-event.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import { MAX_TIMEOUT_MS, evaluateSanction } from "@/domain/moderation/moderation-rules.ts";
import type { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { AUTOMOD_ACTOR, type ExpiredBan, type ScheduledSanction } from "@/domain/moderation/sanction-store.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";
import { logger } from "@/shared/logger.ts";

const MINUTE_MS = 60_000;
/** Waits before trying again to apply a sanction; after the last one it is marked failed. */
const APPLY_BACKOFF_MS = [1, 5, 15, 60, 60].map((minutes) => minutes * MINUTE_MS);
/** A ban that cannot be lifted is retried forever, less and less often, up to this wait. */
const MAX_LIFT_WAIT_MS = 6 * 60 * MINUTE_MS;
/** A ban left on a server the bot is no longer on is forgotten after this long. */
const ABANDONED_AFTER_MS = 30 * 24 * 60 * MINUTE_MS;
const DAY_SECONDS = 86_400;
const APPLY_PER_PASS = 10;
/** Unknown member or user. */
const UNKNOWN_PERSON = new Set([10_007, 10_013]);
/** Refusals that trying again cannot change: missing permissions, unknown person, too many bans of people who left. */
const PERMANENT = new Set([50_013, 50_001, 10_007, 10_013, 30_035]);
const BAN_AUDIT_PREFIX = "Sanction programmée";

/** Why a scheduled sanction was not applied; the panel translates these codes. */
export type ScheduleError = "expired" | "bot-left" | "requester" | "not-member" | "discord" | "unreachable";

type Dependencies = Readonly<{
  client: Client;
  sanctionService: SanctionService;
  guildService: GuildService;
  auditLog: AuditLog;
  /** A ban the bot carried out for someone: the anti-nuke counts it against that person, not against the bot. */
  onRemoval?: (guild: Guild, requestedBy: string, targetId: string) => Promise<void> | void;
  clock?: () => Date;
}>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
const codeOf = (error: unknown) => (error as { code?: unknown }).code;

async function memberOrNull(guild: Guild, id: string): Promise<GuildMember | null> {
  try {
    return await guild.members.fetch(id);
  } catch (error) {
    if (UNKNOWN_PERSON.has(Number(codeOf(error)))) return null;
    throw error;
  }
}

/**
 * Applique les sanctions programmées arrivées à échéance et lève les bannissements temporaires terminés. Les deux sont
 * persistés : un redémarrage ne perd rien. Ne doit tourner qu'une fois le client prêt (sinon aucun serveur n'est connu).
 */
export function createScheduledSanctionRunner({
  client,
  sanctionService,
  guildService,
  auditLog,
  onRemoval,
  clock = () => new Date(),
}: Dependencies): () => Promise<void> {
  const audit = (
    action: AuditAction,
    guildId: string,
    actorId: string | null,
    targetId: string,
    metadata: Record<string, string | number | boolean>,
  ) =>
    auditLog
      .append({ id: crypto.randomUUID(), action, guildId, occurredAt: clock(), actorId, targetId, metadata })
      .catch((error: unknown) => logger.error("Failed to append audit event", { action, error: errorText(error) }));
  const actionOf = (item: ScheduledSanction): AuditAction => (item.kind === "ban" ? "moderation.ban" : "moderation.timeout");
  const metadataOf = (item: ScheduledSanction, result: string) => ({
    reason: item.reason,
    result,
    scheduled: true,
    ...(item.source === "panel" ? { source: "panel" } : {}),
  });

  async function give(item: ScheduledSanction, status: "failed" | "skipped", error: string): Promise<void> {
    await sanctionService.finishScheduled(item.id, status, error);
    await audit(actionOf(item), item.guildId, item.requestedBy, item.memberId, metadataOf(item, `${status}:${error}`));
  }

  /** Applies one sanction; throws when Discord could not be reached and it is worth trying again. */
  async function apply(item: ScheduledSanction): Promise<void> {
    const now = clock();
    const remaining = item.endsAt ? item.endsAt.getTime() - now.getTime() : null;

    // The planned end is kept: a bot that was away past it has nothing left to apply.
    if (remaining !== null && remaining < 1_000) {
      await give(item, "skipped", "expired" satisfies ScheduleError);
      return;
    }

    const guild = client.guilds.cache.get(item.guildId);

    if (!guild) {
      await give(item, "failed", "bot-left" satisfies ScheduleError);
      return;
    }

    if (!guild.available) {
      throw new Error("Guild unavailable");
    }

    const [settings, actor, target] = await Promise.all([
      guildService.settings(guild.id),
      memberOrNull(guild, item.requestedBy),
      memberOrNull(guild, item.memberId),
    ]);
    const required = item.kind === "ban" ? "admin" : "moderator";
    let role = actor ? roleOfMember(actor, settings) : "member";

    // A panel administrator need not hold a Discord role, or even be there: their access is checked again, as it is now.
    if (item.source === "panel") {
      const grant = await sanctionService.panelGrant(guild.id, item.requestedBy);
      const manages =
        guild.ownerId === item.requestedBy ||
        grant.manual ||
        actor?.permissions.has(PermissionFlagsBits.Administrator) ||
        actor?.permissions.has(PermissionFlagsBits.ManageGuild);

      if (grant.blocked || !manages) role = "member";
      else if (!hasRole(role, "admin")) role = "admin";
    }

    if (!hasRole(role, required)) {
      await give(item, "failed", "requester" satisfies ScheduleError);
      return;
    }

    if (item.kind === "mute" && !target) {
      await give(item, "failed", "not-member" satisfies ScheduleError);
      return;
    }

    const refusal = evaluateSanction({
      actor: actor
        ? partyOf(actor, role)
        : { id: item.requestedBy, role, isGuildOwner: guild.ownerId === item.requestedBy, position: Number.MAX_SAFE_INTEGER },
      targetId: item.memberId,
      target: target ? partyOf(target, roleOfMember(target, settings)) : null,
      botId: client.user?.id ?? "",
      botCanAct: target ? (item.kind === "ban" ? target.bannable : target.moderatable) : true,
    });

    if (refusal) {
      await give(item, "failed", refusal);
      return;
    }

    const author = actor?.user.username ?? item.requestedBy;
    const discordReason = `${BAN_AUDIT_PREFIX} par ${author} : ${item.reason}`.slice(0, 512);
    const until = item.endsAt ? discordTime(item.endsAt, "f") : null;
    const user = target?.user ?? (await client.users.fetch(item.memberId).catch(() => null));
    const notify = (title: string) =>
      user ? notifyMember(user, title, guild.name, item.reason, until ? `→ ${until}` : undefined) : Promise.resolve();

    if (item.kind === "mute") {
      const duration = Math.min(remaining ?? MAX_TIMEOUT_MS, MAX_TIMEOUT_MS);
      await target?.timeout(duration, discordReason);
      await sanctionService.recordMute(guild.id, item.memberId, item.requestedBy, item.reason, duration);
      await notify(messages.moderation.timeout.dmTitle);
    } else {
      // A banned member shares no server with the bot any more: they are told first, and only once.
      if (target && item.attempts <= 1) await notify(messages.moderation.ban.dmTitle);
      await guild.members.ban(item.memberId, { reason: discordReason, deleteMessageSeconds: item.deleteDays * DAY_SECONDS });
      await sanctionService.recordBan(guild.id, item.memberId, item.requestedBy, item.reason, item.endsAt);
      // The ban is done: failing to count it must not make it be applied a second time.
      await Promise.resolve(onRemoval?.(guild, item.requestedBy, item.memberId)).catch((error: unknown) =>
        logger.error("Could not count a scheduled ban", { id: item.id, error: errorText(error) }),
      );
    }

    await sanctionService.finishScheduled(item.id, "done");
    await audit(actionOf(item), guild.id, item.requestedBy, item.memberId, {
      ...metadataOf(item, "ok"),
      ...(remaining === null ? {} : { durationMinutes: Math.round(remaining / MINUTE_MS) }),
    });
  }

  async function applyDue(): Promise<void> {
    // One at a time: what is cancelled while this pass runs (anti-nuke stopping its requester) is not taken.
    for (let taken = 0; taken < APPLY_PER_PASS; taken += 1) {
      const [item] = await sanctionService.claimDue(1);

      if (!item) return;

      try {
        await apply(item);
      } catch (error) {
        const wait = APPLY_BACKOFF_MS[item.attempts - 1];
        const permanent = PERMANENT.has(Number(codeOf(error)));

        logger.warn("Scheduled sanction failed", { id: item.id, guildId: item.guildId, attempt: item.attempts, error: errorText(error) });

        try {
          if (permanent || wait === undefined) {
            await give(item, "failed", (permanent ? "discord" : "unreachable") satisfies ScheduleError);
          } else {
            await sanctionService.retryScheduled(item.id, new Date(clock().getTime() + wait), errorText(error));
          }
        } catch (storeError) {
          // The reservation expires: the sanction is taken again later.
          logger.error("Could not record a scheduled sanction failure", { id: item.id, error: errorText(storeError) });
        }
      }
    }
  }

  async function lift(ban: ExpiredBan): Promise<void> {
    const guild = client.guilds.cache.get(ban.guildId);

    if (!guild) {
      if (clock().getTime() - ban.endsAt.getTime() > ABANDONED_AFTER_MS) {
        await sanctionService.clear("ban", ban.guildId, ban.memberId, AUTOMOD_ACTOR);
      } else {
        await sanctionService.postponeLift(ban.id, ban.attempts + 1, new Date(clock().getTime() + MAX_LIFT_WAIT_MS));
      }

      return;
    }

    // The list was read a moment ago: a newer ban may have replaced this one since.
    const sanction = await sanctionService.find(ban.id);

    if (!sanction || sanction.revokedAt !== null || sanction.endsAt === null) return;

    try {
      const current = await guild.bans.fetch({ user: ban.memberId, force: true });

      // Every ban the bot issues ends with its recorded reason, and Discord keeps the first one when a temporary ban is
      // replaced. Anything else was re-issued by someone else (an unban and a new ban the bot did not see): not ours to lift.
      const reasons = await sanctionService.temporaryBanReasons(ban.guildId, ban.memberId);
      const issued = current.reason?.trimEnd();

      if (!reasons.some((reason) => issued?.endsWith(`: ${reason.trimEnd()}`))) {
        await sanctionService.adoptReissued(ban.id, current.reason?.trim() || "—");
        await audit("moderation.unban", ban.guildId, null, ban.memberId, { reason: "reissued", result: "skipped" });
        return;
      }

      await guild.bans.remove(ban.memberId, "Fin du bannissement temporaire");
    } catch (error) {
      if (!ALREADY_GONE.has(Number(codeOf(error)))) {
        const wait = Math.min(2 ** ban.attempts * MINUTE_MS, MAX_LIFT_WAIT_MS);

        logger.warn("Could not lift an expired ban", { guildId: ban.guildId, error: errorText(error) });
        await sanctionService.postponeLift(ban.id, ban.attempts + 1, new Date(clock().getTime() + wait));

        if (ban.attempts === 0) {
          await audit("moderation.unban", ban.guildId, null, ban.memberId, { reason: "expired", result: "failed" });
        }

        return;
      }
    }

    await sanctionService.clear("ban", ban.guildId, ban.memberId, AUTOMOD_ACTOR);
    await audit("moderation.unban", ban.guildId, null, ban.memberId, { reason: "expired", result: "ok" });
  }

  async function liftExpired(): Promise<void> {
    for (const ban of await sanctionService.expiredBans()) {
      await lift(ban).catch((error: unknown) =>
        logger.error("Ban expiry crashed", { guildId: ban.guildId, sanctionId: ban.id, error: errorText(error) }),
      );
    }
  }

  return async () => {
    await applyDue();
    await liftExpired();
  };
}
