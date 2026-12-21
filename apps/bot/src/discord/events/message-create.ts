import { Events, MessageType, type Message, type User } from "discord.js";

import { handleEventMessage } from "@/discord/community/random-events.ts";
import { bumpSticky } from "@/discord/engagement/sticky.ts";
import { enforceCounting } from "@/discord/community/counting.ts";
import { rememberMessage } from "@/discord/community/message-log.ts";
import { awardAutoXp } from "@/discord/progress/auto-xp.ts";
import { fireKeyword } from "@/discord/automation/hooks.ts";
import { answerCustomMessage } from "@/discord/tools/custom-messages.ts";
import { enforceAutomod } from "@/discord/automod/enforce.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { InFlightGate } from "@/shared/concurrency.ts";
import { logger } from "@/shared/logger.ts";

/** Auteur du message auquel celui-ci répond : la mention de réponse, sinon le cache (jamais d'appel réseau). */
function repliedAuthor(message: Message): User | null {
  if (message.type !== MessageType.Reply) {
    return null;
  }

  const cached = message.reference?.messageId ? message.channel.messages.cache.get(message.reference.messageId)?.author : undefined;

  return message.mentions.repliedUser ?? cached ?? null;
}

/**
 * Traitements d'XP simultanés. L'XP d'un message n'est pas vitale : quand la base ne suit plus, on en laisse tomber
 * plutôt que d'accaparer le pool que les commandes attendent.
 */
export const MESSAGE_XP_IN_FLIGHT = 40;
const xpGate = new InFlightGate(MESSAGE_XP_IN_FLIGHT);

export const messageCreate = defineEvent({
  name: Events.MessageCreate,
  async execute(context, message) {
    const { activityTracker, phaethonTracker } = context;

    // Messages privés exclus : seuls les serveurs sont suivis.
    if (message.author.bot || !message.inGuild()) {
      return;
    }

    // Compteur infini : un message hors ordre est supprimé et ne compte pour rien (ni activité, ni XP).
    const removed = await enforceCounting(context, message).catch((error: unknown) => {
      logger.warn("Counting failed", { error: error instanceof Error ? error.message : String(error) });

      return false;
    });

    if (removed) {
      return;
    }

    // Journal de messages : copie en mémoire (jamais en base), seulement si le serveur l'a ouvert depuis le panneau.
    await rememberMessage(context, message).catch((error: unknown) => {
      logger.warn("Message log failed", { error: error instanceof Error ? error.message : String(error) });
    });

    // Auto-modération avant tout le reste : un message refusé ne compte pour rien et ne déclenche rien.
    const refused = await enforceAutomod(context, message).catch((error: unknown) => {
      logger.error("Automod failed", { error: error instanceof Error ? error.message : String(error) });

      return false;
    });

    if (refused) {
      return;
    }

    // Message épinglé du salon : remis en bas (au plus une fois toutes les 5 s), sans toucher au message reçu.
    await bumpSticky(context, message).catch((error: unknown) => {
      logger.warn("Sticky failed", { error: error instanceof Error ? error.message : String(error) });
    });

    // Seuls des nombres sont retenus : le contenu du message n'est jamais conservé.
    activityTracker.recordMessage(message.guildId, message.author.id, message.channelId, message.createdAt, {
      characters: message.content.length,
      isReply: message.type === MessageType.Reply,
      attachments: message.attachments.size,
      mentions: message.mentions.users.size,
    });

    // Phaéthon : à quelle heure le membre écrit, et à qui il s'adresse (des identifiants, pas des mots).
    phaethonTracker.recordMessageHour(message.guildId, message.author.id, message.createdAt);

    const replied = repliedAuthor(message);

    if (replied && !replied.bot) {
      phaethonTracker.recordInteraction(message.guildId, message.author.id, replied.id, message.createdAt, {
        replies: 1,
      });
    }

    for (const mentioned of message.mentions.users.values()) {
      // La mention automatique d'une réponse est déjà comptée comme réponse.
      if (!mentioned.bot && mentioned.id !== replied?.id) {
        phaethonTracker.recordInteraction(message.guildId, message.author.id, mentioned.id, message.createdAt, {
          mentions: 1,
        });
      }
    }

    // XP du message (si le serveur a ouvert la progression) : délai, gain dégressif et plafond du jour.
    const releaseXp = xpGate.enter();

    if (releaseXp) {
      try {
        await awardAutoXp(context, message.guildId, message.author.id, "message", message.channel);
      } finally {
        releaseXp();
      }
    }

    // Événement aléatoire en cours dans ce salon : réponse au calcul, lettre du pendu (lu puis oublié, jamais conservé).
    await handleEventMessage(context, message).catch((error: unknown) => {
      logger.warn("Random event message failed", { error: error instanceof Error ? error.message : String(error) });
    });

    // Réponses automatiques écrites par les administrateurs (déclencheur -> texte), avec un délai entre deux réponses.
    await answerCustomMessage(context, message).catch((error: unknown) => {
      logger.warn("Custom message failed", { error: error instanceof Error ? error.message : String(error) });
    });

    // Automatisations du serveur (déclencheur « un message contient un mot ») : le texte sert à comparer, puis disparaît.
    await fireKeyword(context, message).catch((error: unknown) => {
      logger.warn("Automations failed on message", { error: error instanceof Error ? error.message : String(error) });
    });
  },
});
