import { SlashCommandSubcommandBuilder } from "discord.js";

import type { Command } from "@/discord/commands/command.ts";
import { buildSearchPanel } from "@/discord/commands/phaethon/search-panel.ts";
import { searchFilterRows } from "@/discord/commands/phaethon/search-filters.ts";
import { guildIdOf } from "@/discord/guild.ts";
import { messages } from "@/discord/messages.ts";
import { respondPrivately } from "@/discord/ui/replies.ts";
import type { SearchCriteria } from "@/domain/phaethon/phaethon-types.ts";

const text = messages.phaethon.search;

/** Critères de départ d'une recherche : aucun filtre, triée par messages. */
export const freshCriteria = (): SearchCriteria => ({ sort: "messages" });

/**
 * Recherche de membres par critères combinés (« actifs la nuit, qui jouent à X, arrivés ce mois-ci »…). Aucune option :
 * les filtres se règlent dans le message (menus, bouton, formulaire) et les résultats s'y affichent, sans nouveau message.
 */
export const searchCommand: Command = {
  definition: new SlashCommandSubcommandBuilder().setName("search").setDescription(text.description).toJSON(),
  requiredRole: "admin",
  async execute(interaction, { searchDrafts }) {
    const criteria = searchDrafts.open(guildIdOf(interaction), interaction.user.id, freshCriteria());

    await respondPrivately(interaction, buildSearchPanel(null, criteria, searchFilterRows(criteria, interaction.user.id)));
  },
};
