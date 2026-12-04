import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { socialScopeOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { respond } from "@/discord/ui/replies.ts";
import { SOCIAL_ACTIONS, isDirectMessageScope, isSocialAction, type CountKind } from "@/domain/social/social-types.ts";

const text = messages.social.commands.top;

/** `/social top` : les dix membres qui ont le plus reçu (ou fait) d'interactions ici, toutes ou une seule. */
export const socialTopCommand: Command = {
  definition: new SlashCommandSubcommandBuilder()
    .setName("top")
    .setDescription(text.description)
    .addStringOption((option) =>
      option
        .setName("type")
        .setDescription(text.kindOption)
        .addChoices({ name: text.kindReceived, value: "received" }, { name: text.kindGiven, value: "given" })
        .setRequired(false),
    )
    .addStringOption((option) =>
      option
        .setName("action")
        .setDescription(text.actionOption)
        .addChoices(...SOCIAL_ACTIONS.map((action) => ({ name: messages.social.actionNames[action], value: action })))
        .setRequired(false),
    )
    .toJSON(),
  requiredRole: "member",
  async execute(interaction, { socialService }) {
    const scope = socialScopeOf(interaction);
    const kind: CountKind = interaction.options.getString("type") === "given" ? "given" : "received";
    const chosen = interaction.options.getString("action");
    const action = chosen && isSocialAction(chosen) ? chosen : null;
    const ranking = await socialService.ranking(scope, kind, action);
    const where = isDirectMessageScope(scope) ? messages.social.commands.scopeDirect : messages.social.commands.scopeGuild;

    await respond(
      interaction,
      createPanel({
        category: "social",
        title: text.title(kind, where),
        description: action ? `-# ${messages.social.actionNames[action]}` : undefined,
        blocks: [
          {
            kind: "text",
            text:
              ranking.length > 0
                ? ranking.map((row, index) => text.line(index + 1, `<@${row.memberId}>`, row.total)).join("\n")
                : text.none,
          },
        ],
      }),
      { mentions: [] },
    );
  },
};
