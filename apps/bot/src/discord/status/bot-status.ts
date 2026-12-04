import { ActivityType, type Client } from "discord.js";

import { formatNumber } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { logger } from "@/shared/logger.ts";

/** Le statut change toutes les 5 minutes (Discord limite les changements de présence : 5 toutes les 20 s). */
export const STATUS_INTERVAL_MS = 5 * 60_000;

/** Longueur maximale du texte d'une activité chez Discord. */
const ACTIVITY_MAX = 128;

export type StatusStats = Readonly<{ servers: number; members: number }>;

/**
 * Les phrases qui tournent sous le nom du bot : d'abord le nombre de serveurs et de membres, puis les astuces et la
 * nouveauté. Pure : les chiffres viennent de l'appelant.
 */
export function statusLines(stats: StatusStats): readonly string[] {
  const { servers, tips, news } = messages.status;

  return [servers(stats.servers, formatNumber(stats.members)), ...tips, news].map((line) => line.slice(0, ACTIVITY_MAX));
}

type Scheduler = Readonly<{
  every: (callback: () => void, ms: number) => unknown;
  cancel: (handle: unknown) => void;
}>;

const realScheduler: Scheduler = {
  every: (callback, ms) => setInterval(callback, ms),
  cancel: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
};

/**
 * Statut du bot : pastille « en ligne » et activité « Regarde … », avec une phrase différente à chaque tour. À démarrer
 * quand le client est prêt (`start`), à arrêter à l'extinction (`stop`). Le planificateur est injectable pour les tests.
 */
export function createBotStatus(scheduler: Scheduler = realScheduler) {
  let handle: unknown = null;
  let turn = 0;

  const apply = (client: Client<true>) => {
    const members = [...client.guilds.cache.values()].reduce((sum, guild) => sum + guild.memberCount, 0);
    const lines = statusLines({ servers: client.guilds.cache.size, members });
    const name = lines[turn % lines.length]!;

    turn += 1;

    try {
      client.user.setPresence({ status: "online", activities: [{ type: ActivityType.Watching, name }] });
    } catch (error) {
      logger.warn("Could not update the bot status", { error: error instanceof Error ? error.message : String(error) });
    }
  };

  return {
    start(client: Client<true>): void {
      this.stop();
      turn = 0;
      apply(client);
      handle = scheduler.every(() => apply(client), STATUS_INTERVAL_MS);
    },
    stop(): void {
      if (handle !== null) {
        scheduler.cancel(handle);
        handle = null;
      }
    },
  };
}
