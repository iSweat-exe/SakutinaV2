import { directMessageScope } from "@/domain/social/social-types.ts";

/**
 * Le serveur d'une interaction. Le routeur (`events/interaction-create.ts`) refuse déjà toute
 * interaction hors serveur : l'absence d'identifiant ici est une erreur de programmation.
 */
export function guildIdOf(interaction: Readonly<{ guildId: string | null }>): string {
  if (!interaction.guildId) {
    throw new Error("Interaction outside a guild reached a guild handler");
  }

  return interaction.guildId;
}

/**
 * Où se comptent les interactions de `/interact` : le serveur, ou la conversation privée (chacune a ses compteurs, séparés
 * de ceux des serveurs). Les autres commandes restent réservées aux serveurs et utilisent `guildIdOf`.
 */
export function socialScopeOf(interaction: Readonly<{ guildId: string | null; channelId: string | null }>): string {
  if (interaction.guildId) {
    return interaction.guildId;
  }

  if (!interaction.channelId) {
    throw new Error("Direct message interaction without a channel");
  }

  return directMessageScope(interaction.channelId);
}
