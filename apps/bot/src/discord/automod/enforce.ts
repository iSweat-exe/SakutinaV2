import { PermissionFlagsBits, type GuildMember, type Message } from "discord.js";

import { notifyMember } from "@/discord/commands/moderation/shared.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { roleOfMember } from "@/discord/permissions.ts";
import { recordAudit } from "@/discord/audit.ts";
import { chooseViolation, cleanText, evaluateAutomod, type MessageFacts, type Violation } from "@/domain/moderation/automod.ts";
import { defaultLadder, stepFor, type LadderStep } from "@/domain/moderation/automod-ladder.ts";
import { AUTOMOD_RULES } from "@/domain/moderation/automod-rules.ts";
import type { OffenceOutcome } from "@/domain/moderation/automod-store.ts";
import type { AutomodSettings } from "@/domain/guilds/guild-types.ts";
import { AUTOMOD_ACTOR } from "@/domain/moderation/sanction-store.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import { logger } from "@/shared/logger.ts";
import { hasForeignInvite } from "./invites.ts";

const text = messages.automod;

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Signale l'intervention dans le salon de journal choisi dans le panneau ; sans effet s'il est absent ou inaccessible. */
async function announceAutomod(message: Message<true>, channelId: string | null, line: string): Promise<void> {
  if (!channelId) {
    return;
  }

  const channel = message.guild.channels.cache.get(channelId);

  if (!channel?.isSendable()) {
    return;
  }

  await post(channel, createPanel({ category: "admin", title: text.logTitle, description: line })).catch((error: unknown) =>
    logger.warn("Automod could not post its report", { guildId: message.guildId, error: describe(error) }),
  );
}

/** What the member wrote, forwarded messages included. */
const writtenText = (message: Message<true>) =>
  cleanText(
    [message.content, ...[...(message.messageSnapshots?.values() ?? [])].map((snapshot) => snapshot.content ?? "")].join("\n"),
  ).trim();

/** Members mentioned by the author: the ping that comes with a reply is not one, unless also written out. */
function mentionedMembers(message: Message<true>): number {
  const replied = message.mentions.repliedUser?.id;

  return message.mentions.users.filter(
    (user) =>
      !user.bot &&
      user.id !== message.author.id &&
      (user.id !== replied || message.content.includes(`<@${user.id}>`) || message.content.includes(`<@!${user.id}>`)),
  ).size;
}

/**
 * Applique l'auto-modération du serveur à un message : suppression, puis sanction selon l'échelle si la règle la suit.
 * Les modérateurs, les administrateurs et ceux qui gèrent les messages ne sont jamais touchés.
 * Le texte du message sert à décider, puis disparaît : seule la règle enfreinte est journalisée.
 * Renvoie `true` quand le message enfreint une règle : il ne doit alors rien rapporter ni rien déclencher.
 */
export async function enforceAutomod(context: HandlerContext, message: Message<true>, { edited = false } = {}): Promise<boolean> {
  const { guildService, automodService } = context;

  if (message.author.bot) {
    return false;
  }

  const settings = await guildService.settings(message.guildId);
  const { automod } = settings;
  const filters = await automodService.enabledFilters(message.guildId).catch((error: unknown) => {
    logger.warn("Automod could not read the custom filters", { guildId: message.guildId, error: describe(error) });
    return [];
  });

  if (filters.length === 0 && !AUTOMOD_RULES.some((rule) => automod[rule])) {
    return false;
  }

  // Un message modifié arrive sans membre en cache : on le relit avant de juger de son rôle.
  const member = message.member ?? (edited ? await message.guild.members.fetch(message.author.id).catch(() => null) : null);

  if (!member || roleOfMember(member, settings) !== "member" || member.permissions.has(PermissionFlagsBits.ManageMessages)) {
    return false;
  }

  if (automod.exemptRoleIds.some((roleId) => member.roles.cache.has(roleId))) {
    return false;
  }

  return automodService.serialize(message.guildId, message.author.id, async () => {
    const content = writtenText(message);
    // `channel` is read from the cache: a thread the bot has not seen yet is missing there.
    const parentId = message.channel?.isThread?.() ? message.channel.parentId : null;
    const channelIds = parentId ? [message.channelId, parentId] : [message.channelId];
    const facts: MessageFacts = {
      guildId: message.guildId,
      memberId: message.author.id,
      text: content,
      mentionedUsers: mentionedMembers(message),
      roleIds: [...member.roles.cache.keys()],
      channelIds,
      foreignInvite: automod.invites && (await hasForeignInvite(message, content)),
      at: message.createdTimestamp,
    };

    if (!edited) automodService.countChecked(message.guildId);

    // An edit is not a new message: it must not count towards a burst or a repetition.
    const violation = chooseViolation([
      ...evaluateAutomod(facts, edited ? { ...automod, spam: false } : automod, context.spamWindow),
      ...(await automodService.matching(filters, facts)),
    ]);

    if (!violation) {
      return false;
    }

    // Forgotten before anything is awaited: the rest of the burst must not trigger a second sanction.
    if (violation.rule === "spam") context.spamWindow.forget(message.guildId, message.author.id);

    // An edit is written when it is made, not when the message was first sent.
    const writtenAt = (edited ? message.editedTimestamp : null) ?? message.createdTimestamp;

    await punishViolation(context, message, member, automod, violation, writtenAt).catch((error: unknown) => {
      logger.error("Automod could not finish its intervention", {
        guildId: message.guildId,
        rule: violation.rule,
        error: describe(error),
      });
    });

    return true;
  });
}

type Sanction = Readonly<{ outcome: OffenceOutcome; minutes: number | null }>;

const DELETED: Sanction = { outcome: "deleted", minutes: null };

async function punishViolation(
  context: HandlerContext,
  message: Message<true>,
  member: GuildMember,
  automod: AutomodSettings,
  violation: Violation,
  writtenAt: number,
): Promise<void> {
  const { automodService } = context;
  const { rule } = violation;
  const reason = violation.filter ? text.filterReason(violation.filter.name) : text.reasons[rule as keyof typeof text.reasons];
  const deleted = await message.delete().then(
    () => true,
    (error: unknown) => {
      logger.warn("Automod could not delete a message", { guildId: message.guildId, rule, error: describe(error) });
      return false;
    },
  );
  const counts = violation.action === "ladder" && !automodService.isAlreadySanctioned(message.guildId, message.author.id, writtenAt);
  let sanction = DELETED;

  if (counts) {
    const offences = await automodService.offenceCount(message.guildId, message.author.id, automod.windowHours);
    const step = stepFor(automod.ladder ?? defaultLadder(automod.muteMinutes), offences);

    if (step) sanction = await applyStep(context, message, member, step, rule, reason);
  }

  await recordAudit(context, message.guildId, "automod.delete", null, message.author.id, {
    rule,
    result: deleted ? "ok" : "failed",
    ...(violation.filter ? { filter: violation.filter.name } : {}),
    ...(sanction.outcome === "warned" ? { sanction: "warn" } : {}),
  });
  await automodService.record({
    guildId: message.guildId,
    memberId: message.author.id,
    rule,
    filterId: violation.filter?.id ?? null,
    channelId: message.channelId,
    outcome: sanction.outcome,
    minutes: sanction.minutes,
    ladder: counts,
  });

  const outcome =
    sanction.outcome === "deleted"
      ? null
      : sanction.outcome === "muted"
        ? text.outcomes.muted(sanction.minutes ?? 0)
        : sanction.outcome === "banned"
          ? text.outcomes.banned(sanction.minutes)
          : text.outcomes.warned();

  await announceAutomod(message, automod.logChannelId, text.logLine(`<@${message.author.id}>`, `<#${message.channelId}>`, reason, outcome));
}

/** Applies one ladder step; when Discord refuses, the offence stays a mere deletion. */
async function applyStep(
  context: HandlerContext,
  message: Message<true>,
  member: GuildMember,
  step: LadderStep,
  rule: Violation["rule"],
  reason: string,
): Promise<Sanction> {
  const { automodService, moderationService, sanctionService } = context;
  const { guildId } = message;
  const memberId = message.author.id;
  const logFailure = (what: string) => (error: unknown) => {
    logger.error(what, { guildId, error: describe(error) });
  };

  if (step.action === "warn") {
    await moderationService.warn(guildId, memberId, AUTOMOD_ACTOR, reason);
    automodService.noteSanction(guildId, memberId);
    await notifyMember(message.author, text.warned.title, message.guild.name, reason, text.warned.extra);

    return { outcome: "warned", minutes: null };
  }

  if (step.action === "mute") {
    const minutes = step.minutes ?? 60;

    if (!member.moderatable) return DELETED;

    try {
      await member.timeout(minutes * 60_000, `Sakutina : ${reason}`);
    } catch (error) {
      logger.warn("Automod could not mute a member", { guildId, rule, error: describe(error) });
      await recordAudit(context, guildId, "automod.timeout", null, memberId, { rule, result: "failed" });
      return DELETED;
    }

    automodService.noteSanction(guildId, memberId);
    await sanctionService
      .recordMute(guildId, memberId, AUTOMOD_ACTOR, reason, minutes * 60_000)
      .catch(logFailure("Failed to record the automod mute"));
    await recordAudit(context, guildId, "automod.timeout", null, memberId, { rule, durationMinutes: minutes, result: "ok" });
    await notifyMember(message.author, text.muted.title, message.guild.name, reason, text.muted.extra(minutes));

    return { outcome: "muted", minutes };
  }

  if (!member.bannable) return DELETED;

  // Told first: a banned member can no longer be written to.
  await notifyMember(message.author, text.banned.title, message.guild.name, reason, text.banned.extra(step.minutes));

  try {
    await member.ban({ reason: `Sakutina : ${reason}` });
  } catch (error) {
    logger.warn("Automod could not ban a member", { guildId, rule, error: describe(error) });
    await recordAudit(context, guildId, "moderation.ban", null, memberId, { rule, result: "failed" });
    return DELETED;
  }

  automodService.noteSanction(guildId, memberId);
  const endsAt = step.minutes === null ? null : new Date(Date.now() + step.minutes * 60_000);
  await sanctionService.recordBan(guildId, memberId, AUTOMOD_ACTOR, reason, endsAt).catch(logFailure("Failed to record the automod ban"));
  await recordAudit(context, guildId, "moderation.ban", null, memberId, {
    rule,
    result: "ok",
    ...(step.minutes === null ? {} : { durationMinutes: step.minutes }),
  });

  return { outcome: "banned", minutes: step.minutes };
}
