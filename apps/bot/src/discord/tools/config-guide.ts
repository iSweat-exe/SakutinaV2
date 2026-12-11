import { ActionRowBuilder, ChannelSelectMenuBuilder, ChannelType, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { guideSteps } from "@/domain/tools/config-guide.ts";

const text = messages.config;

/** Adresse du panneau de production : un bot installé n'a pas d'autre moyen de la connaître. */
export const PANEL_URL = "https://panel.isweat.pro";

/** L'état de la configuration du serveur, étape par étape, avec le choix du salon d'alertes si besoin. */
export async function buildConfigGuide(context: HandlerContext, guildId: string, ownerId: string, notice?: string): Promise<Panel> {
  const { guildService, toolsService, communityService } = context;
  const [settings, onboarding, tickets, community] = await Promise.all([
    guildService.settings(guildId),
    toolsService.onboardingSettings(guildId),
    toolsService.ticketSettings(guildId),
    communityService.settings(guildId),
  ]);
  const steps = guideSteps(settings, onboarding, tickets, community.messageLog.enabled);
  const lines = steps.map((step) => {
    const copy = text.steps[step.id];
    const detail =
      step.done && step.id === "alerts"
        ? text.steps.alerts.done(`<#${settings.alertChannelId}>`)
        : step.done && step.id === "roles"
          ? text.steps.roles.done(settings.adminRoleIds.length + settings.moderatorRoleIds.length)
          : step.done
            ? (copy as { done: string }).done
            : copy.todo;

    return `**${copy.title}** · ${step.done ? text.done : text.todo}\n${detail}`;
  });
  const remaining = steps.filter((step) => !step.done).length;
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  if (!steps[0]!.done) {
    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId(encodeId("cf", "alerts", ownerId))
          .setPlaceholder(text.pickAlerts)
          .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
    );
  }

  return createPanel({
    category: "admin",
    title: text.title,
    description: [notice, remaining === 0 ? text.allDone : text.intro].filter(Boolean).join("\n\n"),
    fields: lines.map((line, index) => ({ name: `${index + 1}`, value: line })),
    footer: text.panelLink(PANEL_URL),
    rows,
  });
}
