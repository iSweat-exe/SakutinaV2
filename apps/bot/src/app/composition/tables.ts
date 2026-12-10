import type { AppConfig } from "@sakutina/config";
import type { Client } from "discord.js";
import { fileURLToPath } from "node:url";

import { createActivityHandler, type ActivityHandler } from "@/http/activity-server.ts";
import { secureRandom } from "@/domain/casino/casino-rules.ts";
import type { CasinoService } from "@/domain/casino/casino-service.ts";
import { casinoBank } from "@/tables/casino-bank.ts";
import { TableRegistry, defaultRoomOptions } from "@/tables/table-room.ts";
import { logger } from "@/shared/logger.ts";

export type TablesContext = Readonly<{ registry: TableRegistry; handler: ActivityHandler }>;

/** Les tables partagées de l'Activity ; `null` tant que le secret OAuth ou l'identifiant de l'application manque. */
export function composeTables(config: AppConfig, client: Client, casinoService: CasinoService): TablesContext | null {
  const { discordClientSecret: clientSecret, discordApplicationId: clientId } = config;

  if (!clientSecret || !clientId) {
    logger.warn("Activity disabled: missing environment variable", {
      missing: [clientSecret ? null : "DISCORD_CLIENT_SECRET", clientId ? null : "DISCORD_APPLICATION_ID"].filter(Boolean),
    });

    return null;
  }

  const registry = new TableRegistry(casinoBank(casinoService), defaultRoomOptions(secureRandom));
  const handler = createActivityHandler({
    clientId,
    clientSecret,
    registry,
    knowsGuild: (guildId) => client.guilds.cache.has(guildId),
    // L'interface est construite dans apps/activity/dist, à côté du bot.
    distDirectory: fileURLToPath(new URL("../../../../activity/dist", import.meta.url)).replace(/\/$/, ""),
  });

  logger.info("Activity enabled", { clientId });

  return { registry, handler };
}
