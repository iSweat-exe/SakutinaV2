import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type MessageActionRowComponentBuilder } from "discord.js";

import { encodeId } from "@/discord/components/custom-id.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import type { Gate } from "@/domain/verification/verification-types.ts";

/** Le message du portail : un seul bouton, dont l'identifiant porte le portail. Public, ouvert à tous les membres. */
export function renderGate(gate: Gate, guildName: string): Panel {
  return createPanel({
    category: "admin",
    title: gate.title,
    description: messages.verification.gateBody(guildName),
    rows: [
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(encodeId("vf", "start", "0", gate.id))
          .setLabel(gate.buttonLabel)
          .setStyle(ButtonStyle.Primary),
      ),
    ],
  });
}
