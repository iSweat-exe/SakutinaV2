import { SlashCommandSubcommandBuilder, type AutocompleteInteraction } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { announceCancelled, announceSettled, announceWinners } from "@/discord/engagement/giveaway-flow.ts";
import { giveawayPanel } from "@/discord/engagement/giveaway-panels.ts";
import { botCanPost } from "@/discord/engagement/permissions.ts";
import { refusalOf } from "@/discord/engagement/refusals.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel, successPanel } from "@/discord/ui/panels.ts";
import { post, respondPrivately } from "@/discord/ui/replies.ts";
import { MAX_GIVEAWAY_WINNERS, MAX_PRIZE_LENGTH, parseGiveawayDuration } from "@/domain/engagement/engagement-rules.ts";

const text = messages.engagement.giveaway;

/** Propose les giveaways du serveur (ouverts, ou terminés pour `reroll`) : l'identifiant technique reste caché. */
function giveawayAutocomplete(status: "open" | "ended") {
  return async (interaction: AutocompleteInteraction, { engagementService }: HandlerContext): Promise<void> => {
    const guildId = guildIdOf(interaction);
    const typed = interaction.options.getFocused().toLowerCase();
    const choices = (await engagementService.giveawaysForCompletion(guildId, status))
      .filter((giveaway) => giveaway.prize.toLowerCase().includes(typed))
      .map((giveaway) => ({ name: giveaway.prize.slice(0, 100), value: giveaway.id }));

    await interaction.respond(choices.slice(0, 25));
  };
}

const giveawayOption = (builder: SlashCommandSubcommandBuilder) =>
  builder.addStringOption((option) =>
    option.setName("giveaway").setDescription(text.giveawayOption).setAutocomplete(true).setRequired(true),
  );

/** `/giveaway start` : lance un giveaway dans le salon courant (lot libre ou pièces de la réserve du serveur). */
export const giveawayStartCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("start")
    .setDescription(text.startDescription)
    .addStringOption((option) => option.setName("prize").setDescription(text.prizeOption).setRequired(true).setMaxLength(MAX_PRIZE_LENGTH))
    .addStringOption((option) => option.setName("duration").setDescription(text.durationOption).setRequired(true).setMaxLength(12))
    .addIntegerOption((option) =>
      option.setName("winners").setDescription(text.winnersOption).setMinValue(1).setMaxValue(MAX_GIVEAWAY_WINNERS),
    )
    .addIntegerOption((option) => option.setName("coins").setDescription(text.coinsOption).setMinValue(1).setMaxValue(1_000_000_000))
    .addRoleOption((option) => option.setName("role").setDescription(text.roleOption))
    .toJSON(),
  requiredRole: "admin",
  async execute(interaction, { engagementService }) {
    const guildId = guildIdOf(interaction);
    const channel = interaction.channel;
    const durationMs = parseGiveawayDuration(interaction.options.getString("duration", true));

    if (!channel?.isSendable() || !botCanPost(interaction.guild, channel.id)) {
      await respondPrivately(
        interaction,
        errorPanel({ category: "community", title: text.errorTitle, description: text.missingPermission(`<#${interaction.channelId}>`) }),
      );
      return;
    }

    if (durationMs === null) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.errorTitle, description: text.duration }));
      return;
    }

    const started = await refusalOf(() =>
      engagementService.startGiveaway({
        guildId,
        channelId: channel.id,
        hostId: interaction.user.id,
        prize: interaction.options.getString("prize", true),
        coins: interaction.options.getInteger("coins") ?? 0,
        winners: interaction.options.getInteger("winners") ?? 1,
        durationMs,
        requiredRoleId: interaction.options.getRole("role")?.id ?? null,
      }),
    );

    if (!started.ok) {
      await respondPrivately(interaction, started.panel);
      return;
    }

    try {
      const message = await post(channel, giveawayPanel(started.value));

      await engagementService.setGiveawayMessage(started.value.id, message.id);
    } catch (error) {
      // Nothing was posted: the giveaway would stay open with no message to click on.
      await engagementService.cancel(started.value.id, guildId).catch(() => undefined);
      throw error;
    }

    await respondPrivately(
      interaction,
      successPanel({ category: "community", title: text.title, description: text.startDone(`<#${channel.id}>`) }),
    );
  },
};

/** `/giveaway end` : termine un giveaway tout de suite et tire les gagnants. */
export const giveawayEndCommand: Command = {
  definition: giveawayOption(new SlashCommandSubcommandBuilder().setName("end").setDescription(text.endDescription)).toJSON(),
  requiredRole: "admin",
  autocomplete: giveawayAutocomplete("open"),
  async execute(interaction, { engagementService }) {
    const settled = await refusalOf(() =>
      engagementService.endNow(interaction.options.getString("giveaway", true), guildIdOf(interaction)),
    );

    if (!settled.ok) {
      await respondPrivately(interaction, settled.panel);
      return;
    }

    if (!settled.value) {
      await respondPrivately(interaction, errorPanel({ category: "community", title: text.errorTitle, description: text.closed }));
      return;
    }

    await announceSettled(interaction.client, settled.value);
    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.endDone }));
  },
};

/** `/giveaway reroll` : tire de nouveaux gagnants parmi les participants qui ne sont pas les gagnants actuels (lots sans pièces). */
export const giveawayRerollCommand: Command = {
  definition: giveawayOption(new SlashCommandSubcommandBuilder().setName("reroll").setDescription(text.rerollDescription)).toJSON(),
  requiredRole: "admin",
  autocomplete: giveawayAutocomplete("ended"),
  async execute(interaction, { engagementService }) {
    const rerolled = await refusalOf(() =>
      engagementService.reroll(interaction.options.getString("giveaway", true), guildIdOf(interaction)),
    );

    if (!rerolled.ok) {
      await respondPrivately(interaction, rerolled.panel);
      return;
    }

    await announceWinners(interaction.client, rerolled.value, rerolled.value.winnerIds);
    await respondPrivately(
      interaction,
      successPanel({ category: "community", title: text.title, description: text.rerollDone(rerolled.value.winnerIds) }),
    );
  },
};

/** `/giveaway cancel` : annule un giveaway ouvert, sans tirage ni pièces versées. */
export const giveawayCancelCommand: Command = {
  definition: giveawayOption(new SlashCommandSubcommandBuilder().setName("cancel").setDescription(text.cancelDescription)).toJSON(),
  requiredRole: "admin",
  autocomplete: giveawayAutocomplete("open"),
  async execute(interaction, { engagementService }) {
    const cancelled = await refusalOf(() =>
      engagementService.cancel(interaction.options.getString("giveaway", true), guildIdOf(interaction)),
    );

    if (!cancelled.ok) {
      await respondPrivately(interaction, cancelled.panel);
      return;
    }

    await announceCancelled(interaction.client, cancelled.value);
    await respondPrivately(interaction, successPanel({ category: "community", title: text.title, description: text.cancelDone }));
  },
};
