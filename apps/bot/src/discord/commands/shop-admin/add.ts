import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { emptyDraft } from "@/discord/shop-admin/item-draft.ts";
import { itemEditorPanel } from "@/discord/shop-admin/item-editor-panel.ts";
import { respond } from "@/discord/ui/replies.ts";

const text = messages.shopAdmin;

/** `/shop-admin add` : ouvre l'éditeur d'article (menus, boutons et formulaires, dans un seul message). Conditions de vente et dates : depuis le panneau. */
export const addItemCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("add").setDescription(text.add.description).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { guildService, itemDrafts }) {
    const guildId = guildIdOf(interaction);
    const { currencyName } = await guildService.settings(guildId);
    const draft = itemDrafts.open(guildId, interaction.user.id, emptyDraft());

    await respond(interaction, itemEditorPanel(draft, interaction.user.id, currencyName), { ephemeral: true });
  },
};
