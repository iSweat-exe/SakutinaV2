import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { handlerOf } from "@/discord/professions/handlers.ts";
import { buildPlayPicker } from "@/discord/professions/panels.ts";
import { professionName, replyOnProfessionError } from "@/discord/professions/shared.ts";
import { warningPanel } from "@/discord/ui/panels.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import { PROFESSIONS } from "@/domain/professions/catalog.ts";

const text = messages.job;

/**
 * `/job play` : joue au métier choisi, ou à l'unique métier débloqué, ou propose le choix. Le jeu propre à chaque métier
 * est dans son gestionnaire (`discord/professions/handlers.ts`) : ici, rien ne dépend d'un métier en particulier.
 */
export const jobPlayCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("play")
    .setDescription(text.play.description)
    .addStringOption((option) =>
      option
        .setName("profession")
        .setDescription(text.professionOption)
        .addChoices(...PROFESSIONS.map((profession) => ({ name: professionName(profession.id), value: profession.id }))),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, context) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await context.guildService.settings(guildId);

    await replyOnProfessionError(interaction, currencyName, async () => {
      const unlocked = (await context.professionService.overview(guildId, interaction.user.id)).filter((entry) => entry.unlocked);
      const wanted = interaction.options.getString("profession");

      if (wanted && !unlocked.some((entry) => entry.professionId === wanted)) {
        await respondPrivately(
          interaction,
          warningPanel({ category: "economy", title: text.play.title, description: text.play.notUnlocked(professionName(wanted)) }),
        );

        return;
      }

      const chosen = wanted ?? (unlocked.length === 1 ? unlocked[0]?.professionId : undefined);

      if (!chosen) {
        await respondPrivately(
          interaction,
          unlocked.length === 0
            ? warningPanel({ category: "economy", title: text.play.title, description: text.play.none })
            : buildPlayPicker(
                unlocked.map((entry) => entry.professionId),
                interaction.user.id,
              ),
        );

        return;
      }

      await handlerOf(chosen)?.play(interaction, context);
    });
  },
};
