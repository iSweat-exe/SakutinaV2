import { recordAudit } from "@/discord/audit.ts";
import { refusal } from "@/discord/commands/role/shared.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { messages } from "@/discord/messages.ts";
import { refreshRoleJob, roleJobPanel } from "@/discord/roles/role-job-panels.ts";
import { roleRefusal } from "@/discord/roles/role-safety.ts";
import { errorPanel, successPanel, warningPanel } from "@/discord/ui/panels.ts";
import { acknowledge, editOriginal, post, respondPrivately, update } from "@/discord/ui/replies.ts";
import { hasRole } from "@/domain/permissions/permissions.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.roles;

/**
 * `/role` : la confirmation appartient à celui qui l'a demandée, le bouton « Arrêter » du message public à tout
 * administrateur.
 */
export const roleComponents: ComponentHandler = {
  namespace: "rl",
  anyone: true,
  async handle(interaction, context, id, { role: invokerRole }) {
    const guild = interaction.guild;

    if (!interaction.isButton() || !guild) {
      return;
    }

    if (!hasRole(invokerRole, "admin") || (id.action !== "stop" && id.ownerId !== interaction.user.id)) {
      await respondPrivately(interaction, refusal(text.notAllowed));
      return;
    }

    if (id.action === "abort") {
      await update(interaction, warningPanel({ category: "admin", title: text.abortedTitle, description: text.aborted }));
      return;
    }

    if (id.action === "stop") {
      const job = await context.roleJobService.get(id.args[0] ?? "");
      const stopped = job?.guildId === guild.id && job.status === "running" ? await context.roleJobService.cancel(guild.id) : null;

      if (!stopped) {
        await respondPrivately(
          interaction,
          warningPanel({ category: "admin", title: text.nothingToCancelTitle, description: text.nothingToCancel }),
        );
        return;
      }

      await recordAudit(context, guild.id, "roles.mass_cancelled", interaction.user.id, null, {
        roleId: stopped.roleId,
        added: stopped.added,
      });
      await update(interaction, roleJobPanel(stopped));
      return;
    }

    const [roleId = "", sourceArgument = "0", bots = "0", duration = "0"] = id.args;

    // Acknowledged first: the checks and the first message take more than one round trip.
    await acknowledge(interaction);

    // Checked again: the role or the administrator's own rank may have changed since the question was asked.
    const target = guild.roles.cache.get(roleId);
    const caller = await guild.members.fetch(interaction.user.id).catch(() => null);
    const refused = target && caller ? roleRefusal(target, caller) : "managed";

    if (!target || !caller || refused) {
      await editOriginal(interaction, refusal(text.refusals[refused ?? "managed"]));
      return;
    }

    const job = await context.roleJobService.start({
      guildId: guild.id,
      roleId,
      sourceRoleId: sourceArgument === "0" ? null : sourceArgument,
      includeBots: bots === "1",
      durationSeconds: Number(duration) || null,
      requestedBy: interaction.user.id,
      channelId: interaction.channelId,
    });

    if (!job) {
      await editOriginal(interaction, errorPanel({ category: "admin", title: text.busyTitle, description: text.busy }));
      return;
    }

    await recordAudit(context, guild.id, "roles.mass_started", interaction.user.id, null, {
      roleId,
      sourceRoleId: job.sourceRoleId,
      bots: job.includeBots,
      durationSeconds: job.durationSeconds,
    });

    let announced = false;
    const channel = interaction.channel;

    if (channel?.isSendable()) {
      try {
        const message = await post(channel, roleJobPanel(job));
        await context.roleJobService.setMessage(job.id, message.id);
        announced = true;

        // The first step may have run while the message was being posted.
        const current = await context.roleJobService.get(job.id);

        if (current && current.status !== "running") {
          await refreshRoleJob(interaction.client, current);
        }
      } catch (error) {
        logger.warn("Could not post the mass role progress", {
          guildId: guild.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    await editOriginal(
      interaction,
      successPanel({ category: "admin", title: text.startedTitle, description: announced ? text.started : text.startedSilently }),
    );
  },
};
