import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type GuildMember, type MessageActionRowComponentBuilder } from "discord.js";

import type { ComponentHandler } from "@/discord/components/handler.ts";
import { messages } from "@/discord/messages.ts";
import { PANEL_URL } from "@/discord/tools/panel-link.ts";
import { errorPanel, infoPanel, warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { LINK_TTL_MS } from "@/domain/verification/risk-rules.ts";

const text = messages.verification;

/**
 * Le bouton d'un portail. La réponse est privée (visible du seul membre) et dans le salon même : aucun message privé,
 * donc rien à débloquer côté Discord. Le lien est personnel, à usage unique et expire en 10 minutes.
 */
export const verificationComponents: ComponentHandler = {
  namespace: "vf",
  anyone: true,
  async handle(interaction, { verificationService }, id) {
    const member = interaction.member as GuildMember | null;
    const [gateId] = id.args;

    if (!interaction.isButton() || !interaction.guild || !member || !gateId) {
      return;
    }

    const gate = await verificationService.gate(gateId);

    if (!gate || !gate.enabled || gate.guildId !== interaction.guildId || !verificationService.available) {
      await respondPrivately(interaction, errorPanel({ category: "admin", title: text.closedTitle, description: text.closed }));
      return;
    }

    if (member.roles.cache.has(gate.roleId)) {
      await respondPrivately(
        interaction,
        infoPanel({ category: "admin", title: text.alreadyTitle, description: text.already(`<@&${gate.roleId}>`) }),
      );
      return;
    }

    const issued = await verificationService.issueLink(gate, interaction.user.id, PANEL_URL);

    if (!issued.ok) {
      await respondPrivately(interaction, warningPanel({ category: "admin", title: text.limitedTitle, description: text.limited }));
      return;
    }

    await respondPrivately(
      interaction,
      infoPanel({
        category: "admin",
        title: text.linkTitle,
        description: text.link(LINK_TTL_MS / 60_000),
        rows: [
          new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
            new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(issued.url).setLabel(text.openButton),
          ),
        ],
      }),
    );
  },
};
