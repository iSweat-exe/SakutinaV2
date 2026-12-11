import type { ComponentHandler } from "@/discord/components/handler.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { buildConfigGuide } from "@/discord/tools/config-guide.ts";
import { update } from "@/discord/ui/replies.ts";

/** Menu du guide `/config start` : choisit le salon d'alertes (le routeur a déjà vérifié que c'est l'administrateur du guide). */
export const configComponents: ComponentHandler = {
  namespace: "cf",
  async handle(interaction, context, id, invoker) {
    if (!interaction.isChannelSelectMenu() || id.action !== "alerts" || invoker.role === "member") {
      return;
    }

    const guildId = guildIdOf(interaction);
    const channelId = interaction.values[0];

    if (!channelId) {
      return;
    }

    await context.guildService.setAlertChannel(guildId, channelId);
    await context.auditLog
      .append({
        id: crypto.randomUUID(),
        action: "settings.alerts",
        guildId,
        occurredAt: new Date(),
        actorId: interaction.user.id,
        targetId: null,
        metadata: { channel: channelId, source: "discord" },
      })
      .catch(() => undefined);

    await update(interaction, await buildConfigGuide(context, guildId, id.ownerId, messages.config.alertsSaved(`<#${channelId}>`)));
  },
};
