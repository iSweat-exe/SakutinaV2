import type { AppConfig } from "@sakutina/config";
import type { Client } from "discord.js";
import { fileURLToPath } from "node:url";

import packageJson from "../../../package.json" with { type: "json" };
import type { AdventureApi } from "@/adventure/adventure-api.ts";
import { createActivityHandler, type ActivityHandler } from "@/http/activity-server.ts";
import { secureRandom } from "@/domain/casino/casino-rules.ts";
import type { CasinoService } from "@/domain/casino/casino-service.ts";
import type { EconomyContext } from "@/discord/handler-context.ts";
import type { CosmeticService } from "@/domain/casino/cosmetic-service.ts";
import type { DeveloperService } from "@/domain/developers/developer-service.ts";
import type { CommunityService } from "@/domain/community/community-service.ts";
import { casinoBank } from "@/tables/casino-bank.ts";
import { TableRegistry, defaultRoomOptions } from "@/tables/table-room.ts";
import { logger } from "@/shared/logger.ts";

export type TablesContext = Readonly<{ registry: TableRegistry; handler: ActivityHandler; adventure: AdventureApi }>;

/** Shared tables of the Activity; `null` while the OAuth secret or the application id is missing. */
export function composeTables(
  config: AppConfig,
  client: Client,
  casinoService: CasinoService,
  communityService: CommunityService,
  observeEconomy: EconomyContext["observeEconomy"],
  developers: DeveloperService,
  cosmetics: CosmeticService,
  adventure: AdventureApi,
  closing: () => boolean,
): TablesContext | null {
  const { discordClientSecret: clientSecret, discordApplicationId: clientId } = config;

  if (!clientSecret || !clientId) {
    logger.warn("Activity disabled: missing environment variable", {
      missing: [clientSecret ? null : "DISCORD_CLIENT_SECRET", clientId ? null : "DISCORD_APPLICATION_ID"].filter(Boolean),
    });

    return null;
  }

  const registry = new TableRegistry(
    casinoBank(casinoService, async (guildId, memberId) => (await communityService.xp(guildId, memberId))?.xp ?? 0, cosmetics),
    { ...defaultRoomOptions(secureRandom), isDeveloper: (memberId) => developers.isDeveloper(memberId) },
  );
  // A wallet that moves outside the tables (`/work`, a payment) reaches connected players by push, not by polling.
  observeEconomy((_entry, account) => registry.walletChanged(account.guildId, account.memberId, account.wallet));
  const handler = createActivityHandler({
    clientId,
    clientSecret,
    registry,
    adventure,
    closing,
    botAvatarUrl: () => client.user?.displayAvatarURL({ extension: "png", size: 128 }) ?? null,
    build: { version: packageJson.version, commit: config.gitCommit },
    knowsGuild: (guildId) => client.guilds.cache.has(guildId),
    // The Dockerfile builds the interface into apps/activity/dist, next to the bot.
    distDirectory: fileURLToPath(new URL("../../../../activity/dist", import.meta.url)).replace(/\/$/, ""),
  });

  logger.info("Activity enabled", { clientId });

  return { registry, handler, adventure };
}
