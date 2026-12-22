import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { formatNumber } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { editPosted } from "@/discord/ui/replies.ts";
import type { RoleJob } from "@/domain/roles/role-types.ts";
import type { Tone } from "@/discord/ui/theme.ts";

const text = messages.roles;

const TONES: Readonly<Record<RoleJob["status"], Tone>> = { running: "info", done: "success", cancelled: "warning", failed: "danger" };

/** « 30 min », « 2 h », « 7 j » : la plus grande unité exacte. */
export function roleDurationText(seconds: number): string {
  if (seconds % 86_400 === 0) return `${seconds / 86_400} j`;
  if (seconds % 3_600 === 0) return `${seconds / 3_600} h`;

  return `${Math.round(seconds / 60)} min`;
}

/** The progress of a mass operation, edited as it goes; the stop button stays while it runs. */
export function roleJobPanel(job: RoleJob): Panel {
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  if (job.status === "running") {
    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeId("rl", "stop", "0", job.id))
          .setLabel(text.progress.stop)
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  }

  const processed = Math.max(job.processed, 0);

  return createPanel({
    category: "admin",
    tone: TONES[job.status],
    title: text.status(job.status),
    fields: [
      { name: text.progress.role, value: `<@&${job.roleId}>` },
      {
        name: text.progress.target,
        value: job.sourceRoleId ? text.progress.holders(`<@&${job.sourceRoleId}>`) : text.progress.everyone,
      },
      { name: text.progress.duration, value: job.durationSeconds ? roleDurationText(job.durationSeconds) : text.progress.permanent },
      { name: text.progress.done, value: text.progress.count(formatNumber(processed), formatNumber(Math.max(job.total, processed))) },
      {
        name: text.progress.result,
        value: text.progress.counts(formatNumber(job.added), formatNumber(job.skipped), formatNumber(job.failed)),
      },
      ...(job.failure ? [{ name: text.progress.reason, value: text.failure(job.failure) }] : []),
    ],
    rows,
  });
}

/** Edits the progress message, if there is one and it can still be edited. */
export async function refreshRoleJob(client: Client, job: RoleJob): Promise<void> {
  if (!job.messageId) {
    return;
  }

  const channel = client.channels.cache.get(job.channelId);

  if (channel?.isSendable()) {
    await editPosted(channel, job.messageId, roleJobPanel(job)).catch(() => undefined);
  }
}
