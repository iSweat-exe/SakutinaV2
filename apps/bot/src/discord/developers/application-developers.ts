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
