import type { Message, MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";

import { VOTE_DOWN, VOTE_UP } from "@/discord/commands/suggestion/send.ts";
import type { CommunityService } from "@/domain/community/community-service.ts";
import { logger } from "@/shared/logger.ts";

/** Que faire d'un vote sur une suggestion : le retirer (pour sa propre suggestion), ou retirer l'autre vote du même membre. */
export type VoteDecision = Readonly<{ removeOwn: boolean; removeOpposite: string | null }>;

export function decideVote(authorId: string, voterId: string, emoji: string): VoteDecision | null {
  if (emoji !== VOTE_UP && emoji !== VOTE_DOWN) {
    return null;
  }

  return voterId === authorId
    ? { removeOwn: true, removeOpposite: null }
    : { removeOwn: false, removeOpposite: emoji === VOTE_UP ? VOTE_DOWN : VOTE_UP };
}

/**
 * Un vote par membre et pas pour sa propre suggestion. Seuls comptent le pouce levé et le pouce baissé sur un message du bot qui est une suggestion
 * enregistrée ; le reste (autres réactions, autres messages) n'est jamais touché. Sans « Gérer les messages », le bot ne peut
 * pas retirer une réaction : le vote reste, sans plus.
 */
export async function enforceSuggestionVote(
  communityService: CommunityService,
  botId: string | undefined,
  message: Message | null,
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
): Promise<void> {
  const emoji = reaction.emoji.name;

  if (!message || !emoji || !botId || message.author?.id !== botId || (emoji !== VOTE_UP && emoji !== VOTE_DOWN)) {
    return;
  }

  const record = await communityService.suggestionByMessage(message.id);

  if (!record) {
    return;
  }

  const decision = decideVote(record.authorId, user.id, emoji);

  if (!decision) {
    return;
  }

  try {
    if (decision.removeOwn) {
      await reaction.users.remove(user.id);
    } else if (decision.removeOpposite) {
      await message.reactions.cache.get(decision.removeOpposite)?.users.remove(user.id);
    }
  } catch (error) {
    logger.warn("Could not enforce the suggestion vote rules", {
      guildId: record.guildId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
