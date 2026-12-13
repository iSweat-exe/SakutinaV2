import type { Collection, Message } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { expectedCount, parseCount } from "@/domain/community/counting.ts";
import { logger } from "@/shared/logger.ts";

/** Messages relus quand le précédent n'est pas un nombre (bruit laissé pendant une panne du bot). */
const FALLBACK_LOOKBACK = 20;

/**
 * Messages d'un même salon traités l'un après l'autre : sans cela, deux « 5 » postés ensemble verraient chacun un « 4 »
 * pour précédent et passeraient tous les deux.
 */
const queues = new Map<string, Promise<unknown>>();

function serialized<Result>(channelId: string, task: () => Promise<Result>): Promise<Result> {
  const run = (queues.get(channelId) ?? Promise.resolve()).then(task, task);
  const tail = run.catch(() => undefined);

  queues.set(channelId, tail);
  void tail.then(() => {
    if (queues.get(channelId) === tail) {
      queues.delete(channelId);
    }
  });

  return run;
}

function countOf(candidate: Message): number | null {
  return candidate.author.bot ? null : parseCount(candidate.content);
}

/** Le dernier nombre posté avant ce message : le message juste avant, ou à défaut le plus récent des derniers. */
async function previousCount(message: Message<true>): Promise<number | null> {
  const [before] = (await message.channel.messages.fetch({ limit: 1, before: message.id })).values();

  if (!before) {
    return null;
  }

  const direct = countOf(before);

  if (direct !== null) {
    return direct;
  }

  const older: Collection<string, Message> = await message.channel.messages.fetch({ limit: FALLBACK_LOOKBACK, before: before.id });

  for (const candidate of older.values()) {
    const count = countOf(candidate);

    if (count !== null) {
      return count;
    }
  }

  return null;
}

/**
 * Compteur infini : dans le salon choisi, un message doit être le nombre qui suit le précédent (le premier est 1).
 * Seuls les deux derniers messages sont lus, jamais tout le salon, et rien n'est conservé. Renvoie `true` quand le
 * message a été supprimé (le reste du traitement du message n'a plus lieu d'être).
 */
export async function enforceCounting(context: HandlerContext, message: Message<true>): Promise<boolean> {
  const { counting } = await context.communityService.settings(message.guildId);

  if (counting.channelId !== message.channelId) {
    return false;
  }

  return serialized(message.channelId, async () => {
    try {
      const given = parseCount(message.content);

      if (given !== null && given === expectedCount(await previousCount(message))) {
        return false;
      }

      await message.delete();

      return true;
    } catch (error) {
      logger.warn("Counting check failed", { error: error instanceof Error ? error.message : String(error) });

      return false;
    }
  });
}
