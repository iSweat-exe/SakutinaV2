import type { GuildMember } from "discord.js";

import type { ComponentHandler } from "@/discord/components/handler.ts";
import { GIVEAWAY_NAMESPACE } from "@/discord/engagement/giveaway-panels.ts";
import { refusalOf } from "@/discord/engagement/refusals.ts";
import { messages } from "@/discord/messages.ts";
import { successPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";

const text = messages.engagement.giveaway;

/** Le bouton « Participer » : ouvert à tous ; un second clic retire la participation. */
export const giveawayComponents: ComponentHandler = {
  namespace: GIVEAWAY_NAMESPACE,
  anyone: true,
  async handle(interaction, { engagementService }, id) {
    const [giveawayId] = id.args;

    if (!interaction.isButton() || id.action !== "join" || !giveawayId || !interaction.guildId) {
      return;
    }

    const giveaway = await engagementService.giveaway(giveawayId);
    const member = interaction.member as GuildMember | null;
    const required = giveaway?.requiredRoleId ?? null;
    const eligible = !required || (member?.roles.cache.has(required) ?? false);
    const result = await refusalOf(
      () => engagementService.toggleEntry(giveawayId, interaction.guildId ?? "", interaction.user.id, eligible),
      required ? `<@&${required}>` : undefined,
    );

    await respondPrivately(
      interaction,
      result.ok
        ? successPanel({ category: "community", title: text.title, description: result.value === "joined" ? text.entered : text.left })
        : result.panel,
    );
  },
};
