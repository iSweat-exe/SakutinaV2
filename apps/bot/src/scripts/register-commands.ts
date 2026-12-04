import { REST } from "discord.js";

import { readAppConfig } from "@sakutina/config";

import { publishCommands } from "@/discord/commands/publish.ts";
import { logger } from "@/shared/logger.ts";

/**
 * Publie les slash commands pour tous les serveurs (`bun run commands:register`), même si Discord les a déjà. Le bot
 * fait la même chose seul au démarrage quand elles ont changé (`REGISTER_COMMANDS_ON_START`).
 */
async function main(): Promise<void> {
  const config = readAppConfig();

  if (!config.discordApplicationId) {
    throw new Error("DISCORD_APPLICATION_ID is required to register Discord commands.");
  }

  const rest = new REST({ version: "10" }).setToken(config.discordToken);

  await publishCommands({ rest, applicationId: config.discordApplicationId, legacyGuildId: config.legacyGuildId, force: true });
}

try {
  await main();
} catch (error) {
  logger.error("Command registration failed", {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exitCode = 1;
}
