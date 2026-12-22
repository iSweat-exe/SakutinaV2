import type { ChatInputCommandInteraction, GuildMember, SlashCommandSubcommandBuilder, User } from "discord.js";

import { recordAudit } from "@/discord/audit.ts";
import type { Invoker } from "@/discord/commands/command.ts";
import { done, inspectTarget, readReason, refusalPanel, refusalText } from "@/discord/commands/moderation/shared.ts";
import { discordTime } from "@/discord/formatting.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_REASON_LENGTH, MAX_SCHEDULE_AHEAD_MS, MAX_SCHEDULED_SANCTIONS, parseDuration } from "@/domain/moderation/moderation-rules.ts";
import type { SanctionKind } from "@/domain/moderation/sanction-store.ts";

const text = messages.moderation;

/** The options `tempban` and `tempmute` share: who, how long, why, and optionally from when. */
export function addTemporaryOptions(builder: SlashCommandSubcommandBuilder, durationText: string): SlashCommandSubcommandBuilder {
  builder
    .addUserOption((option) => option.setName("member").setDescription(text.memberOption).setRequired(true))
    .addStringOption((option) => option.setName("duration").setDescription(durationText).setRequired(true).setMaxLength(10))
    .addStringOption((option) =>
      option.setName("reason").setDescription(text.reasonOption).setRequired(true).setMaxLength(MAX_REASON_LENGTH),
    )
    .addStringOption((option) => option.setName("start_in").setDescription(text.scheduled.startOption).setMaxLength(10));

  return builder;
}

export type TemporaryRequest = Readonly<{
  user: User;
  reason: string;
  duration: number;
  /** `null`: applied right away. */
  delay: number | null;
}>;

/** Reads the shared options; replies with what is wrong and returns null when a duration cannot be read. */
export async function readTemporary(
  interaction: ChatInputCommandInteraction,
  maxDuration: number,
  invalidDuration: string,
): Promise<TemporaryRequest | null> {
  const invalid = async (description: string) => {
    await respondPrivately(interaction, errorPanel({ category: "admin", title: text.timeout.invalidTitle, description }));

    return null;
  };
  const duration = parseDuration(interaction.options.getString("duration", true), maxDuration);

  if (duration === null) {
    return invalid(invalidDuration);
  }

  const start = interaction.options.getString("start_in")?.trim();
  const delay = start ? parseDuration(start, MAX_SCHEDULE_AHEAD_MS) : null;

  if (start && delay === null) {
    return invalid(text.scheduled.invalidStart);
  }

  return { user: interaction.options.getUser("member", true), reason: readReason(interaction), duration, delay };
}

/** Stores a sanction for later, after the same guards as an immediate one; they are checked again when it is applied. */
export async function scheduleSanction(
  interaction: ChatInputCommandInteraction,
  context: HandlerContext,
  invoker: Invoker,
  request: TemporaryRequest & Readonly<{ kind: SanctionKind; delay: number; deleteDays: number; botCan: (member: GuildMember) => boolean }>,
): Promise<void> {
  const { kind, user, reason, duration, delay, deleteDays } = request;
  const guildId = guildIdOf(interaction);
  const audit = (result: string, extra: Record<string, string | number> = {}) =>
    recordAudit(context, guildId, "sanction.scheduled", interaction.user.id, user.id, { kind, reason, result, ...extra });
  const { refusal } = await inspectTarget(interaction, context, invoker, {
    user,
    requireMember: kind === "mute",
    botCan: request.botCan,
  });

  if (refusal) {
    await audit(`refused:${refusal}`);
    await respondPrivately(interaction, refusalPanel(refusalText(refusal)));
    return;
  }

  if ((await context.sanctionService.scheduledOf(guildId, MAX_SCHEDULED_SANCTIONS)).length >= MAX_SCHEDULED_SANCTIONS) {
    await respondPrivately(
      interaction,
      errorPanel({ category: "admin", title: text.scheduled.fullTitle, description: text.scheduled.full(MAX_SCHEDULED_SANCTIONS) }),
    );
    return;
  }

  const now = new Date();
  const startsAt = new Date(now.getTime() + delay);
  const endsAt = new Date(startsAt.getTime() + duration);
  const scheduled = await context.sanctionService.schedule({
    guildId,
    memberId: user.id,
    kind,
    reason,
    requestedBy: interaction.user.id,
    source: "command",
    deleteDays,
    requestedAt: now,
    startsAt,
    endsAt,
  });

  await audit("ok", { startsAt: startsAt.toISOString(), durationMinutes: Math.round(duration / 60_000) });
  await respondPrivately(
    interaction,
    done(
      text.scheduled.addedTitle,
      text.scheduled.added(scheduled.id, text.scheduled.kinds[kind], `<@${user.id}>`, discordTime(startsAt, "f"), discordTime(endsAt, "f")),
    ),
  );
}
