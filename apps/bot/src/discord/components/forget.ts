import { guildIdOf } from "@/discord/guild.ts";
import { buildForgetCancelled, buildForgetDone } from "@/discord/commands/tracking/forget-panel.ts";
import type { ComponentHandler } from "@/discord/components/handler.ts";
import { update } from "@/discord/ui/replies.ts";

/** Confirmation de `/me forget` : seul « Effacer » supprime quoi que ce soit. */
export const forgetComponents: ComponentHandler = {
  namespace: "fg",
  async handle(
    interaction,
    {
      activityService,
      communityService,
      progressService,
      messageCache,
      economyService,
      cosmeticService,
      memberService,
      phaethonService,
      shopService,
      socialService,
      toolsService,
      automationService,
      inviteService,
      professionService,
      engagementService,
      fishingBoard,
      bugService,
    },
    id,
  ) {
    if (!interaction.isButton()) {
      return;
    }

    if (id.action === "confirm") {
      // Les données effacées sont toujours celles de l'utilisateur qui clique, vérifié propriétaire par le routeur.
      // « Tout effacer » vaut pour tous les serveurs du bot, pas seulement celui de la commande.
      const guildIds = new Set([guildIdOf(interaction), ...interaction.client.guilds.cache.keys()]);

      for (const guildId of guildIds) {
        await activityService.forget(guildId, interaction.user.id);
        await phaethonService.forget(guildId, interaction.user.id);
        await memberService.forget(guildId, interaction.user.id);
        // L'argent ne disparaît pas : le solde retourne à la réserve du serveur, les actions au serveur.
        await economyService.forget(guildId, interaction.user.id);
        // Inventaire, achats, boosts et rôles temporaires de la boutique : effacés, sans remboursement.
        await shopService.forget(guildId, interaction.user.id);
        // Cosmétiques de l'Activity achetés.
        await cosmeticService.forget(guildId, interaction.user.id);
        // Compteurs d'interactions du serveur et mariage (global : il disparaît dès le premier passage).
        await socialService.forget(guildId, interaction.user.id);
        // Suggestions envoyées : l'auteur que le bot gardait. Le texte publié reste sur Discord, sans nom.
        await communityService.forget(guildId, interaction.user.id);
        // XP gagnée par heure et chronologie de progression.
        await progressService.forget(guildId, interaction.user.id);
        // Tickets ouverts (le numéro, la date et le membre ; les salons restent à l'équipe de support).
        await toolsService.forget(guildId, interaction.user.id);
        // Exécutions d'automatisation mises en attente par un délai (des identifiants, jamais un message).
        await automationService.forget(guildId, interaction.user.id);
        // Son arrivée par invitation, et son nom sur les invitations qu'il a faites (les compteurs des autres restent).
        await inviteService.forget(guildId, interaction.user.id);
        // Métiers : niveaux, stocks, parcelles, ligne à l'eau et prix de marché ne sont pas à lui ; ses données le sont.
        fishingBoard.release(guildId, interaction.user.id);
        await professionService.forget(guildId, interaction.user.id);
        // Son anniversaire et ses participations aux giveaways.
        await engagementService.forget(guildId, interaction.user.id);
      }
      // Rapports de bug envoyés (tous serveurs).
      await bugService.forget(interaction.user.id);
      // Compteurs d'interactions des conversations privées : une seule fois, ils ne dépendent d'aucun serveur.
      await socialService.forgetDirectMessages(interaction.user.id);
      // Ses messages gardés en mémoire pour le journal de messages (tous serveurs).
      messageCache.forgetMember(interaction.user.id);
      await update(interaction, buildForgetDone());
    } else if (id.action === "cancel") {
      await update(interaction, buildForgetCancelled());
    }
  },
};
