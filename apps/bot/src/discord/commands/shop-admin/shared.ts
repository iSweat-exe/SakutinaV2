import type { AutocompleteInteraction } from "discord.js";

import { nameChoices } from "@/discord/commands/shop/shared.ts";
import { guildIdOf } from "@/discord/guild.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";

/** Propose les articles du serveur (archivés compris si `includeArchived`), à partir de la saisie. */
export async function itemAutocomplete(interaction: AutocompleteInteraction, { shopService }: HandlerContext): Promise<void> {
  const { items } = await shopService.catalog(guildIdOf(interaction));

  await interaction.respond(nameChoices(items, interaction.options.getFocused()));
}
