import { Drain } from "@/shared/drain.ts";
import type { AppConfig } from "@sakutina/config";
import packageJson from "../../../package.json" with { type: "json" };
import type { Client } from "discord.js";

import { createAlertPoster, createChannelPoster } from "@/discord/alerts/alert-poster.ts";
import type { CoreContext } from "@/discord/handler-context.ts";
import { GuildSync } from "@/discord/guilds/guild-sync.ts";
import { InviteTracker } from "@/discord/invites/invite-tracker.ts";
import { InviteService } from "@/domain/invites/invite-service.ts";
import { createStaffNotifier } from "@/discord/staff/staff-notifier.ts";
import { StaffAlerts } from "@/domain/telemetry/staff-alerts.ts";
import { TelemetryService } from "@/domain/telemetry/telemetry-service.ts";
import { DeveloperService } from "@/domain/developers/developer-service.ts";
import { GuildService } from "@/domain/guilds/guild-service.ts";
import { ToolsService } from "@/domain/tools/tools-service.ts";
import { HealthService } from "@/domain/health/health-service.ts";
import { randomNsfwImage } from "@/shared/nsfw-images.ts";
import { createEmbedLibrary } from "../embed-library.ts";
import { createFontLoader } from "../font-loader.ts";
import { createSceneRenderer } from "../scene-renderer.ts";
import type { Storage } from "../storage.ts";

/** Le contexte commun, plus l'envoi de messages dans un salon (utilisé par l'anti-raid, pas par les commandes). */
export type CoreParts = CoreContext & Readonly<{ postToChannel: ReturnType<typeof createChannelPoster> }>;

/** Serveurs, alertes, santé, journal d'audit : ce dont tous les autres groupes dépendent. */
export function composeCore(config: AppConfig, storage: Storage, client: Client): CoreParts {
  const guildService = new GuildService(storage.guildStore);
  const toolsService = new ToolsService(storage.toolsStore);

  const developers = new DeveloperService(storage.developerStore, config.developerIds);
  const staffAlerts = new StaffAlerts();

  staffAlerts.attach(createStaffNotifier(client, developers));

  return {
    config,
    guildService,
    developers,
    telemetry: new TelemetryService(storage.telemetryStore, () => new Date(), staffAlerts),
    guildSync: new GuildSync(guildService, toolsService),
    toolsService,
    alerts: createAlertPoster(client, guildService, async (guildId) => (await guildService.settings(guildId)).modules.phaethon),
    postToChannel: createChannelPoster(client, guildService),
    auditLog: storage.auditLog,
    drain: new Drain(),
    sceneRenderer: createSceneRenderer(),
    embedLibrary: createEmbedLibrary({ revalidate: config.environment !== "production" }),
    fontLoader: createFontLoader({ ...(config.fontCacheDirectory ? { directory: config.fontCacheDirectory } : {}) }),
    healthService: new HealthService({
      environment: config.environment,
      version: packageJson.version,
      commit: config.gitCommit,
      isDiscordReady: () => client.isReady(),
      discordPing: () => client.ws.ping,
    }),
    inviteTracker: new InviteTracker(),
    inviteService: new InviteService(storage.inviteStore),
    nsfwImages: (category) => randomNsfwImage(category),
  };
}
