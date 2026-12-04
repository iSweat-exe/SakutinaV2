import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildInteractionPanel } from "@/discord/commands/interact/interact-panel.ts";
import { refusalPanel } from "@/discord/commands/social-refusals.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { errorPanel } from "@/discord/ui/panels.ts";
import { respond, respondPrivately } from "@/discord/ui/replies.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import { SOCIAL_ACTIONS, type SocialAction } from "@/domain/social/social-types.ts";

function interactCommand(action: SocialAction): Command {
  return {
    definition: new SlashCommandSubcommandBuilder()
      .setName(action)
      .setDescription(messages.social.actions[action].description)
      .addUserOption((option) => option.setName("member").setDescription(messages.social.memberOption).setRequired(false))
      .toJSON(),
    requiredRole: "member",
    async execute(interaction, { socialService }) {
      const scope = socialScopeOf(interaction);
      const target = interaction.options.getUser("member");
      const text = messages.social.interact;

      if (target?.bot) {
        await respondPrivately(interaction, errorPanel({ category: "social", title: text.botTitle, description: text.bot }));
        return;
      }

      try {
        // Les refus (module ou action fermés, soi-même) restent privés : on les décide avant de répondre à tout le monde.
        await socialService.assertOpen(scope, action, interaction.user.id, target?.id ?? null);
      } catch (error) {
        if (error instanceof SocialError) {
          await respondPrivately(interaction, refusalPanel(error));
          return;
        }

        throw error;
      }

      // Le GIF vient d'un service externe : il peut dépasser les 3 s de réponse initiale.
      await interaction.deferReply();

      const result = await socialService.interact(scope, interaction.user.id, target?.id ?? null, action);

      await respond(
        interaction,
        buildInteractionPanel({
          action,
          actorId: interaction.user.id,
          targetId: target?.id ?? null,
          gif: result.gif,
          count: result.count,
          direct: !interaction.guildId,
          issuedAt: Math.floor(Date.now() / 1_000),
        }),
        { mentions: target ? [target.id] : [] },
      );
    },
  };
}

/** Une sous-commande par action de `/interact`, avec une cible facultative. */
export const interactCommands: readonly Command[] = SOCIAL_ACTIONS.map(interactCommand);
