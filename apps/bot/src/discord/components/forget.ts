import { guildIdOf } from "@/discord/guild.ts";
import { buildForgetCancelled, buildForgetDone, buildForgetWorking } from "@/discord/commands/tracking/forget-panel.ts";
import type { ComponentHandler, ComponentInteraction } from "@/discord/components/handler.ts";
import { editOriginal, update } from "@/discord/ui/replies.ts";
import type { MemberFootprint } from "@/domain/members/member-footprint.ts";
import { DIRECT_MESSAGE_SCOPE_PREFIX } from "@/domain/social/social-types.ts";

/**
 * « Tout effacer » vaut pour tous les serveurs, pas seulement celui de la commande. The servers come from the stored data
 * (including the ones the bot has left) and from the member cache (counters not yet written), not from the whole bot.
 */
async function concernedGuilds(interaction: ComponentInteraction, footprint: MemberFootprint): Promise<ReadonlySet<string>> {
  const stored = await footprint.guildsOf(interaction.user.id);
  const cached = [...interaction.client.guilds.cache.entries()]
    .filter(([, guild]) => stored === null || guild.members?.cache.has(interaction.user.id))
    .map(([guildId]) => guildId);

  return new Set([
    guildIdOf(interaction),
    ...cached,
    ...(stored ?? []).filter((guildId) => !guildId.startsWith(DIRECT_MESSAGE_SCOPE_PREFIX)),
  ]);
}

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
      memberFootprint,
      phaethonService,
      shopService,
      roleGrantService,
      sanctionService,
      automodService,
      socialService,
      toolsService,
      automationService,
      inviteService,
      professionService,
      engagementService,
      fishingBoard,
      bugService,
      antiNuke,
    },
    id,
  ) {
    if (!interaction.isButton()) {
      return;
    }

    if (id.action === "confirm") {
      // Les données effacées sont toujours celles de l'utilisateur qui clique, vérifié propriétaire par le routeur.
      // Answered before the work starts: erasing can outlast Discord's 3 s, and the buttons must not be pressed twice.
      await update(interaction, buildForgetWorking());

      for (const guildId of await concernedGuilds(interaction, memberFootprint)) {
        await activityService.forget(guildId, interaction.user.id);
        await phaethonService.forget(guildId, interaction.user.id);
        await memberService.forget(guildId, interaction.user.id);
        // L'argent ne disparaît pas : le solde retourne à la réserve du serveur, les actions au serveur.
        await economyService.forget(guildId, interaction.user.id);
        // Rôles temporaires choisis par le membre (boutique, menus) : retirés ; ceux du staff expirent à leur heure.
        await roleGrantService.forget(guildId, interaction.user.id);
        // Inventaire, achats et boosts de la boutique : effacés, sans remboursement.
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
        // Anti-nuke : les photos (ses rôles, ses permissions de salon), les incidents et la liste de confiance.
        await antiNuke.forget(guildId, interaction.user.id);
        // Sanctions programmées déjà traitées ; celles en attente restent, comme les sanctions en cours.
        await sanctionService.forget(guildId, interaction.user.id);
        await automodService.forget(guildId, interaction.user.id);
      }
      // Rapports de bug envoyés (tous serveurs).
      await bugService.forget(interaction.user.id);
      // Compteurs d'interactions des conversations privées : une seule fois, ils ne dépendent d'aucun serveur.
      await socialService.forgetDirectMessages(interaction.user.id);
      // Ses messages gardés en mémoire pour le journal de messages (tous serveurs).
      messageCache.forgetMember(interaction.user.id);
      await editOriginal(interaction, buildForgetDone());
    } else if (id.action === "cancel") {
      await update(interaction, buildForgetCancelled());
    }
  },
};
