import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { auditReason, done, sanction } from "@/discord/commands/moderation/shared.ts";
import { addTemporaryOptions, readTemporary, scheduleSanction } from "@/discord/commands/moderation/temporary.ts";
import { discordTime } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { MAX_TIMEOUT_MS } from "@/domain/moderation/moderation-rules.ts";

const text = messages.moderation;

/** Un mute Discord (28 jours au plus), maintenant ou plus tard. */
export const tempmuteCommand: Command = {
  definition: addTemporaryOptions(
    new SlashCommandSubcommandBuilder().setName("tempmute").setDescription(text.tempmute.description),
    text.timeout.durationOption,
  ).toJSON(),
  requiredRole: "moderator",
  async execute(interaction, context, invoker) {
    const request = await readTemporary(interaction, MAX_TIMEOUT_MS, text.timeout.invalid);

    if (!request) {
      return;
    }

    const { user, reason, duration, delay } = request;

    if (delay !== null) {
      await scheduleSanction(interaction, context, invoker, {
        ...request,
        kind: "mute",
        delay,
        deleteDays: 0,
        botCan: (member) => member.moderatable,
      });
      return;
    }

    const until = discordTime(new Date(Date.now() + duration), "f");

    await sanction(interaction, context, invoker, {
      action: "moderation.timeout",
      user,
      reason,
      requireMember: true,
      botCan: (member) => member.moderatable,
      perform: async (member) => {
        await member?.timeout(duration, auditReason(interaction, reason));
      },
      success: () => done(text.tempmute.title, text.tempmute.text(`<@${user.id}>`, until)),
      notify: { title: text.timeout.dmTitle, extra: `→ ${until}` },
      metadata: { durationMinutes: Math.round(duration / 60_000) },
    });
  },
};
