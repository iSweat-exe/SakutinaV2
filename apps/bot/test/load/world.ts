import type { AppConfig } from "@sakutina/config";
import { Client, GatewayIntentBits } from "discord.js";
import postgres from "postgres";

import { composeActivity } from "@/app/composition/activity.ts";
import { composeAutomation } from "@/app/composition/automation.ts";
import { composeCommunity } from "@/app/composition/community.ts";
import { composeCore } from "@/app/composition/core.ts";
import { composeEconomy } from "@/app/composition/economy.ts";
import { composeModeration } from "@/app/composition/moderation.ts";
import { composePhaethon } from "@/app/composition/phaethon.ts";
import { composeProfessions } from "@/app/composition/professions.ts";
import { composeRoles } from "@/app/composition/roles.ts";
import { composeProgress } from "@/app/composition/progress.ts";
import { createStorage } from "@/app/storage.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { startLatencyProxy, type LatencyProxy } from "./latency-proxy.ts";

export const PG_PORT = 55432;
const PROXY_PORT = 55433;
const DATABASE = "sakutina";

export type World = Readonly<{
  context: HandlerContext;
  proxy: LatencyProxy;
  /** The periodic jobs `startBackgroundJobs` runs, with the same wiring as `start-application.ts` (those that need no Discord). */
  jobs: Readonly<Record<string, () => Promise<unknown>>>;
  /** Guild ids the simulation seeded (what `client.guilds.cache` would hold). */
  guilds: { ids: string[] };
  /** Direct connection (no added latency) for seeding and for reading the server's own view. */
  admin: ReturnType<typeof postgres>;
  close: () => Promise<void>;
}>;

const config = (url: string): AppConfig => ({
  discordToken: "x",
  discordApplicationId: null,
  discordClientSecret: null,
  turnstileSecretKey: null,
  verificationApiSecret: null,
  verificationHashSalt: null,
  legacyGuildId: null,
  adminRoleIds: [],
  moderatorRoleIds: [],
  alertChannelId: null,
  developerIds: [],
  trackPresence: false,
  registerCommandsOnStart: false,
  fontCacheDirectory: null,
  gitCommit: null,
  databaseUrl: url,
  shardCount: null,
  databasePoolMax: Number(process.env.POOL_MAX ?? 10),
  port: 0,
  environment: "load-test",
});

/** Rebuilds the production composition (same pool, same stores, same services) against the latency proxy. */
export async function createWorld(rttMs: number): Promise<World> {
  const proxy = startLatencyProxy({ listenPort: PROXY_PORT, targetPort: PG_PORT, rttMs: 0 });
  const admin = postgres(`postgres://postgres@127.0.0.1:${PG_PORT}/${DATABASE}`, { max: 2, onnotice: () => undefined });
  const target = process.env.DIRECT ? PG_PORT : PROXY_PORT;
  const storage = await createStorage(config(`postgres://postgres@127.0.0.1:${target}/${DATABASE}`));
  // Never logged in: the client only exists because some services read its (empty) caches.
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const appConfig = config("");
  const { postToChannel, ...core } = composeCore(appConfig, storage, client);
  const activity = composeActivity(storage);
  const phaethon = composePhaethon(storage, activity);
  const { antiRaidService, runModerationCommands, ...moderation } = composeModeration(storage, client, {
    guildService: core.guildService,
    postToChannel,
    config: appConfig,
  });
  const roles = composeRoles(storage, client);
  const economy = composeEconomy(storage, client, core, roles.roleGrantService);
  const community = composeCommunity(storage, economy.economyService);
  const progress = composeProgress(storage, economy);
  const professions = composeProfessions(storage);
  const automation = composeAutomation(storage, client, { ...economy, ...community, ...progress });
  const context: HandlerContext = {
    ...core,
    ...activity,
    ...phaethon,
    ...moderation,
    ...roles,
    ...economy,
    ...community,
    ...progress,
    ...professions,
    ...automation,
  };
  proxy.setRttMs(rttMs);
  const { activityService, phaethonService, progressService, guildService } = context;
  const guilds = { ids: [] as string[] };
  const jobs: World["jobs"] = {
    "flush activity+phaethon (60 s)": async () => {
      await activityService.flush();
      await phaethonService.flush();
    },
    "flush progress (60 s)": () => progressService.flush(),
    "panel poll (5 s)": async () => {
      await runModerationCommands();
      await context.raidGuard.runPanelCommands();
      await context.raidGuard.sweep();
      await storage.toolsStore.rolePanelsToSync();
    },
    "purge retention (6 h)": async () => {
      await activityService.purgeExpired(new Date());
      await storage.auditLog.purgeBefore(new Date(Date.now() - 30 * 86_400_000));
      await phaethonService.purgeDeparted();
      await phaethonService.purgeExpired(new Date());
    },
    "phaethon alerts (30 min, all guilds)": async () => {
      for (const guildId of guilds.ids) await phaethonService.evaluateAlerts(guildId);
    },
    "settings refresh (10 s TTL, all guilds)": async () => {
      for (const guildId of guilds.ids) await guildService.settings(guildId);
    },
  };
  void antiRaidService;

  return {
    jobs,
    guilds,
    context,
    proxy,
    admin,
    close: async () => {
      proxy.stop();
      await storage.close();
      await admin.end({ timeout: 2 });
      await client.destroy();
    },
  };
}

/** Wipes the data between scenarios (the schema stays). */
export async function resetData(admin: World["admin"]): Promise<void> {
  const tables = await admin<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'`;
  await admin.unsafe(`TRUNCATE ${tables.map((table) => `"${table.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
}
