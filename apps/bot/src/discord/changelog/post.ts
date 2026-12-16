import type { Client } from "discord.js";

import type { SendResult } from "@/domain/changelog/changelog-service.ts";
import type { ChangelogEntry } from "@/domain/changelog/entries.ts";
import { changelogPanel } from "@/discord/commands/bot/changelog-panel.ts";
import { messages } from "@/discord/messages.ts";
import { post } from "@/discord/ui/replies.ts";

/** Codes d'erreur Discord « salon inconnu » et « message inconnu » : déjà disparu, rien à faire. */
const UNKNOWN_CHANNEL = 10003;
const UNKNOWN_MESSAGE = 10008;

/**
 * Publie une version dans le salon choisi. Renvoie `false` si le salon n'existe plus ou n'accepte pas le bot : le
 * service rend alors la réservation et réessaiera. Sinon renvoie où le message est publié, pour que le suivant le remplace.
 */
export function createChangelogSender(client: Client): (guildId: string, channelId: string, entry: ChangelogEntry) => Promise<SendResult> {
  return async (guildId, channelId, entry) => {
    const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);

    if (!channel?.isSendable()) {
      return false;
    }

    const message = await post(channel, changelogPanel(entry, { announce: true }));

    return { channelId, messageId: message.id };
  };
}

/** Supprime une ancienne annonce. Un message ou un salon déjà disparu compte comme fait ; toute autre erreur remonte. */
export function createChangelogRemover(client: Client): (guildId: string, channelId: string, messageId: string) => Promise<void> {
  return async (guildId, channelId, messageId) => {
    const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);

    if (!channel?.isTextBased()) {
      return;
    }

    try {
      await channel.messages.delete(messageId);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : null;

      if (code !== UNKNOWN_MESSAGE && code !== UNKNOWN_CHANNEL) {
        throw error;
      }
    }
  };
}

/** Combien de messages récents du salon sont examinés pour retrouver d'anciennes annonces non suivies. */
const LEGACY_SCAN = 50;

/**
 * Retrouve les annonces que le bot a postées avant de suivre leurs identifiants : messages du bot dont le titre est celui
 * d'une annonce. Une lecture impossible (permission) ne renvoie rien.
 */
export function createChangelogFinder(client: Client): (guildId: string, channelId: string) => Promise<readonly string[]> {
  const marker = messages.changelog.announceFooter;

  return async (guildId, channelId) => {
    const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);
    const self = client.user?.id;

    if (!channel?.isTextBased() || !self) {
      return [];
    }

    const recent = await channel.messages.fetch({ limit: LEGACY_SCAN }).catch(() => null);

    if (!recent) {
      return [];
    }

    return [...recent.values()]
      .filter(
        (message) =>
          message.author.id === self &&
          message.components.some((component) => JSON.stringify(component.toJSON()).includes(JSON.stringify(marker).slice(1, -1))),
      )
      .map((message) => message.id);
  };
}
