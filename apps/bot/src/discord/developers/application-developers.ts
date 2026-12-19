import type { DeveloperProfile } from "@/domain/developers/developer-store.ts";
import { logger } from "@/shared/logger.ts";
import { Team, TeamMemberMembershipState, TeamMemberRole, type Client } from "discord.js";

/**
 * Les développeurs d'après Discord : l'équipe qui possède l'application (membres ayant accepté l'invitation, hors rôle
 * « lecture seule »), ou son propriétaire si l'application n'appartient pas à une équipe.
 */
export async function fetchApplicationDeveloperIds(client: Client<true>): Promise<string[]> {
  const application = await client.application.fetch();
  const owner = application.owner;

  if (owner instanceof Team) {
    const ids = new Set<string>();

    if (owner.ownerId) {
      ids.add(owner.ownerId);
    }
    for (const member of owner.members.values()) {
      if (member.membershipState === TeamMemberMembershipState.Accepted && member.role !== TeamMemberRole.ReadOnly) {
        ids.add(member.id);
      }
    }

    return [...ids];
  }

  return owner ? [owner.id] : [];
}

const AVATAR_PREFIX = "https://cdn.discordapp.com/";

/**
 * Nom d'affichage et photo de chaque développeur, pour le panneau. Un compte introuvable est simplement absent du résultat
 * (son dernier profil connu est gardé) ; la liste est celle de l'équipe, donc courte.
 */
export async function fetchDeveloperProfiles(client: Client<true>, ids: readonly string[]): Promise<Map<string, DeveloperProfile>> {
  const profiles = new Map<string, DeveloperProfile>();

  for (const id of ids) {
    try {
      const user = await client.users.fetch(id);
      const avatar = user.displayAvatarURL({ extension: "png", size: 64 });

      profiles.set(id, {
        displayName: (user.globalName ?? user.username).slice(0, 100),
        avatarUrl: avatar.startsWith(AVATAR_PREFIX) && avatar.length <= 300 ? avatar : null,
      });
    } catch (error) {
      logger.info("Could not read a developer's Discord profile", { error: error instanceof Error ? error.message : String(error) });
    }
  }

  return profiles;
}
