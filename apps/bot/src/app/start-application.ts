import type { AppConfig } from "@sakutina/config";
import { Events } from "discord.js";

import { InstanceLease } from "@/domain/instance/instance-lease.ts";
import { createMassRoleRunner } from "@/discord/roles/mass-role-runner.ts";
import { createEventRunner } from "@/discord/community/random-events.ts";
import { createChangelogFinder, createChangelogRemover, createChangelogSender } from "@/discord/changelog/post.ts";
import { settleStale } from "@/discord/professions/fishing-flow.ts";
import { ChangelogService } from "@/domain/changelog/changelog-service.ts";
import { fireLedgerEntry, fireProgressNotice } from "@/discord/automation/hooks.ts";
import { createNoticeAnnouncer } from "@/discord/progress/notices.ts";
import { createVoiceXpRunner } from "@/discord/progress/voice-xp.ts";
import { createBirthdayRunner } from "@/discord/engagement/birthdays.ts";
import { createGiveawayRunner } from "@/discord/engagement/giveaway-runner.ts";
import { createAnniversaryNotifier } from "@/discord/social/anniversary-notifier.ts";
import { fetchApplicationDeveloperIds, fetchDeveloperProfiles } from "@/discord/developers/application-developers.ts";
import { createTodoReminderNotifier } from "@/discord/developers/todo-reminder-notifier.ts";
import { TodoReminderService } from "@/domain/developers/todo-reminders.ts";
import { createDiscordClient } from "@/discord/client.ts";
import { commandPaths } from "@/discord/commands/index.ts";
import { registerEvents } from "@/discord/events/index.ts";
import { createBotStatus } from "@/discord/status/bot-status.ts";
import { keepBotBioInSync } from "@/discord/status/bot-profile.ts";
import { watchShards } from "@/discord/status/shard-report.ts";
import packageJson from "../../package.json" with { type: "json" };
import { publishCommands } from "@/discord/commands/publish.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { settleAllGames } from "@/discord/casino/blackjack-flow.ts";
import { startHealthServer } from "@/http/health-server.ts";
import { createVerificationApi } from "@/discord/verification/verification-api.ts";
import { logger } from "@/shared/logger.ts";
import { createAnniversaryRunner } from "./anniversary-runner.ts";
import { startBackgroundJobs } from "./background-jobs.ts";
import { createInterestRunner } from "./interest-runner.ts";
import { createWeeklyRunner } from "./weekly-runner.ts";
import { syncRolePanels } from "@/discord/tools/role-panels.ts";
import { syncVerificationGates } from "@/discord/verification/gate-sync.ts";
import { composeActivity } from "./composition/activity.ts";
import { composeAdventure } from "./composition/adventure.ts";
import { composeAutomation } from "./composition/automation.ts";
import { composeCommunity } from "./composition/community.ts";
import { composeCore } from "./composition/core.ts";
import { composeEconomy } from "./composition/economy.ts";
import { composeModeration } from "./composition/moderation.ts";
import { composePhaethon } from "./composition/phaethon.ts";
import { composeProfessions } from "./composition/professions.ts";
import { composeProgress } from "./composition/progress.ts";
import { composeRoles } from "./composition/roles.ts";
import { startRoomSnapshots } from "@/tables/room-snapshots.ts";
import { composeTables } from "./composition/tables.ts";
import { createStorage } from "./storage.ts";

const SHUTDOWN_FLUSH_TIMEOUT_MS = 8_000;
/** Time given to the commands already running before their stakes are settled. */
const SHUTDOWN_DRAIN_TIMEOUT_MS = 3_000;
const DEVELOPER_REFRESH_MS = 60 * 60 * 1_000;

/** Assemble les dépendances, démarre les tâches de fond puis connecte le bot à Discord. */
export async function startApplication(config: AppConfig): Promise<void> {
  const storage = await createStorage(config);
  const client = createDiscordClient({ trackPresence: config.trackPresence, shardCount: config.shardCount });
  const shards = watchShards(client);

  // Chaque groupe de services est assemblé dans `composition/` ; le contexte des commandes et des événements les réunit.
  const { postToChannel, ...core } = composeCore(config, storage, client);
  const activity = composeActivity(storage);
  const phaethon = composePhaethon(storage, activity);
  const { antiRaidService, runModerationCommands, runScheduledSanctions, ...moderation } = composeModeration(storage, client, {
    guildService: core.guildService,
    postToChannel,
    config,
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
  const { guildService, guildSync, alerts, healthService, developers } = core;
  const { activityService, memberService, voiceSessionTracker } = activity;
  const { phaethonService, presenceSessions, voiceCoPresence } = phaethon;
  const { moderationService, sanctionService, spamWindow, automodService, raidGuard, antiNuke } = moderation;
  const { economyService, shopService, socialService, quoteService } = economy;
  const { communityService, messageCache, eventBoard, engagementService } = community;
  const { progressService } = progress;
  const { fishingService, fishingBoard, professionService, bugService } = professions;
  const { automationService } = automation;

  const changelogService = new ChangelogService(storage.changelogStore, packageJson.version);

  void changelogService
    .sync()
    .catch((error: unknown) => logger.error("Changelog sync failed", { error: error instanceof Error ? error.message : String(error) }));

  // One bot connected at a time: during a deployment the new instance waits for the old one to stop.
  const lease = new InstanceLease(
    storage.leaseStore,
    `bot:${config.discordApplicationId ?? "default"}`,
    () => void shutdown("instance lease lost"),
  );
  const tables = composeTables(
    config,
    client,
    economy.casinoService,
    communityService,
    economy.observeEconomy,
    developers,
    economy.cosmeticService,
    composeAdventure(client, context),
    () => core.drain.closing || !lease.held,
  );
  const verificationApi = createVerificationApi({
    client,
    service: moderation.verificationService,
    post: postToChannel,
    auditLog: storage.auditLog,
  });
  const healthServer = startHealthServer(config, healthService, tables?.handler, {
    ...verificationApi,
    // Verifying gives a role: only the connected instance can.
    available: () => lease.held && verificationApi.available(),
  });
  const todoReminders = new TodoReminderService(storage.todoReminderStore, createTodoReminderNotifier(client));
  const runGiveaways = createGiveawayRunner(client, engagementService);
  const runBirthdays = createBirthdayRunner(client, engagementService);
  // Started once the lease is held: a waiting instance has no Discord connection and must not take work from the other.
  const startJobs = () =>
    startBackgroundJobs({
      activityService,
      memberService,
      voiceSessionTracker,
      phaethonService,
      moderationService,
      presenceSessions,
      voiceCoPresence,
      alerts,
      guildIds: () => [...client.guilds.cache.keys()],
      sanctionService,
      spamWindow,
      automodService,
      messageCache,
      // Toutes les 5 s : demandes du panneau (modération, anti-raid, anti-nuke), fin des raids calmes depuis 2 minutes,
      // restaurations et photos de l'anti-nuke.
      runPanelCommands: async () => {
        // Before Discord is ready no server is known yet: a request taken now would be marked failed for nothing.
        if (!client.isReady()) return;

        await runModerationCommands();
        await runScheduledSanctions();
        await raidGuard.runPanelCommands();
        await raidGuard.sweep();
        // Panneaux de rôles demandés depuis le panneau web : publiés, mis à jour ou retirés.
        if (client.isReady()) {
          await antiNuke.tick();
          await syncRolePanels(client, storage.toolsStore, (guildId) => core.toolsService.invalidateRoleMenus(guildId));
          await syncVerificationGates(client, moderation.verificationService);
        }
      },
      // Toutes les 30 s : giveaways échus et anniversaires du jour. Purge à 6 h : giveaways finis depuis plus de 30 jours.
      runEngagement: async () => {
        if (client.isReady()) {
          await runGiveaways();
          await runBirthdays();
        }
      },
      purgeEngagement: () => engagementService.purgeExpired(new Date()),
      purgeRaids: () => antiRaidService.purgeExpired(),
      purgeAntiNuke: () => antiNuke.purge(),
      purgeVerification: () => moderation.verificationService.purge(),
      purgeSuggestions: () => communityService.purgeSuggestions(new Date()),
      purgeTickets: () => core.toolsService.purgeTickets(new Date()),
      purgeRolePicks: () => core.toolsService.purgeRolePicks(new Date()),
      // Toutes les 10 s : les délais échus et les automatisations planifiées. Toutes les 6 h : exécutions en attente abandonnées.
      runAutomations: async () => {
        if (client.isReady()) {
          await automationService.runDue();
          await automationService.runSchedules();
        }

        await automationService.flushStats();
        automationService.sweep();
      },
      purgeAutomations: () => automationService.purge(new Date()),
      // Chaque minute : les tâches de l'équipe dont l'échéance approche (une requête indexée, pas de travail par serveur).
      runTodoReminders: async () => (client.isReady() ? await todoReminders.run(new Date()) : 0),
      payInterest: createInterestRunner({ guildIds: () => [...client.guilds.cache.keys()], guildService, economyService }),
      runWeekly: createWeeklyRunner({ guildIds: () => [...client.guilds.cache.keys()], guildService, economyService }),
      purgeCandles: () => economyService.purgeCandles(),
      // Toutes les 30 s : les rôles temporaires arrivés à échéance sont retirés (seulement une fois le client prêt).
      expireRoles: async () => (client.isReady() ? await roles.roleGrantService.expire() : 0),
      // Toutes les 5 s : une tranche des attributions de rôles de masse en cours.
      runMassRoles: createMassRoleRunner(client, roles.roleJobService),
      purgeRoleJobs: () => roles.roleJobService.purge(new Date()),
      purgeShop: () => shopService.purgeExpired(),
      // Toutes les 30 s : événements aléatoires (pluies, défis, pendu) des serveurs qui les ont ouverts.
      // Toutes les 10 min : le cours de l'action Nasdaq est relu (au besoin, un échange le relit aussi).
      refreshQuote: async () => void (await quoteService.refresh()),
      runRandomEvents: createEventRunner({
        client,
        communityService,
        guildService,
        board: eventBoard,
        posts: storage.eventPostStore,
        guildIds: () => [...client.guilds.cache.keys()],
      }),
      // Chaque heure : les anniversaires de mariage du jour, en message privé aux deux époux.
      celebrateAnniversaries: createAnniversaryRunner({ socialService, notify: createAnniversaryNotifier(client) }),
      // Chaque minute : l'XP du vocal. Toutes les 6 h : purge de l'XP par heure (30 jours).
      runProgress: async () => {
        await createVoiceXpRunner({ client, progressService })();
        await progressService.flush();
      },
      // Toutes les 5 minutes : les nouveautés manquantes, une seule fois par serveur et par version.
      runChangelog: async () => {
        if (client.isReady()) {
          await changelogService.publish(
            createChangelogSender(client),
            new Date(),
            createChangelogRemover(client),
            createChangelogFinder(client),
          );
        }
      },
      purgeProgress: () => progressService.purgeExpired(new Date()),
      // Toutes les 30 s : les lignes de pêche dont le minuteur a été perdu sont reprises (appât rendu ou poisson échappé).
      sweepProfessions: async () => {
        if (client.isReady()) {
          await settleStale(client, context, await fishingService.sweep());
        }
      },
      // Lignes de pêche terminées depuis plus d'un jour, rapports de bug résolus depuis 90 jours.
      purgeProfessions: async () => {
        const now = new Date();

        return (await professionService.purgeFinished(new Date(now.getTime() - 24 * 3_600_000))) + (await bugService.purgeResolved(now));
      },
      auditLog: storage.auditLog,
      telemetry: context.telemetry,
    });
  progressService.onNotice(createNoticeAnnouncer(client, context));
  progressService.onNotice((notice) => fireProgressNotice(context, notice));
  economy.observeEconomy((entry, account) => fireLedgerEntry(context, entry, account));
  // Au démarrage, toute ligne de pêche encore à l'eau est abandonnée (les minuteurs ont disparu avec l'ancien processus) :
  // l'appât est rendu et le message du salon est mis à jour.
  client.once(Events.ClientReady, (ready) => {
    void fishingService
      .recover()
      .then((settled) => settleStale(ready, context, settled))
      .catch((error: unknown) =>
        logger.warn("Could not recover the fishing lines", { error: error instanceof Error ? error.message : String(error) }),
      );
  });
  registerEvents(client, context);
  // Pastille « en ligne » et activité « Regarde … » qui tourne, dès que le client est prêt.
  const botStatus = createBotStatus();
  client.once(Events.ClientReady, (ready) => botStatus.start(ready));
  // La bio du bot (« À propos de moi ») se termine par son numéro de version, mis à jour à chaque nouvelle version.
  client.once(Events.ClientReady, (ready) => void keepBotBioInSync(ready, packageJson.version, config.gitCommit));
  // Les développeurs sont ceux de l'équipe de l'application Discord : relus au démarrage puis toutes les heures, pour qu'un
  // changement d'équipe se voie sans redéploiement (et retire l'accès à /dev du panneau).
  let telemetryTimers: ReturnType<typeof setInterval>[] = [];
  client.once(Events.ClientReady, (ready) => {
    const telemetry = context.telemetry;
    telemetry.declareCommands(commandPaths());
    const beat = () =>
      void telemetry.flush({
        pingMs: ready.ws.ping >= 0 ? Math.round(ready.ws.ping) : null,
        memoryMb: Math.round(process.memoryUsage.rss() / 1_048_576),
        shards: shards.snapshot(),
      });
    const daily = () => void telemetry.snapshotGrowth().then(() => telemetry.purge());
    setTimeout(daily, 30_000).unref();
    telemetryTimers = [setInterval(beat, 60_000), setInterval(daily, 60 * 60_000)];
    telemetryTimers.forEach((timer) => timer.unref());
  });
  let developerTimer: ReturnType<typeof setInterval> | undefined;
  client.once(Events.ClientReady, (ready) => {
    const refresh = () =>
      developers.refresh(
        () => fetchApplicationDeveloperIds(ready),
        new Date(),
        (ids) => fetchDeveloperProfiles(ready, ids),
      );

    void refresh();
    developerTimer = setInterval(() => void refresh(), DEVELOPER_REFRESH_MS);
    developerTimer.unref();
  });
  // Les commandes sont publiées seules quand elles ont changé : un déploiement n'attend plus un `commands:register` manuel.
  // Un échec (limite de Discord, réseau) est seulement journalisé : le bot reste utilisable avec les commandes déjà publiées.
  if (config.registerCommandsOnStart) {
    client.once(Events.ClientReady, (ready) => {
      publishCommands({ rest: ready.rest, applicationId: ready.application.id, legacyGuildId: config.legacyGuildId }).then(
        (result) => logger.info("Slash commands checked", result),
        (error: unknown) =>
          logger.warn("Could not publish the slash commands", { error: error instanceof Error ? error.message : String(error) }),
      );
    });
  }

  let shuttingDown = false;
  let jobs: ReturnType<typeof startBackgroundJobs> | undefined;
  let roomSnapshots: ReturnType<typeof startRoomSnapshots> | undefined;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    logger.info("Shutdown signal received", { signal });
    jobs?.stop();
    fishingBoard.clear();
    botStatus.stop();
    guildSync.stop();
    clearInterval(developerTimer);
    telemetryTimers.forEach((timer) => clearInterval(timer));
    // Nothing new from here on, and what is running ends first: no stake must arrive after the settlement.
    await core.drain.close(SHUTDOWN_DRAIN_TIMEOUT_MS);
    // Les mains de blackjack en cours sont terminées : aucune mise n'est perdue à l'arrêt.
    await settleAllGames(context).catch(() => undefined);
    // Stakes on shared tables are given back the same way.
    await roomSnapshots?.stop();
    tables?.adventure.dispose();
    await tables?.registry.abortAll().catch(() => undefined);
    const closedAt = new Date();
    voiceSessionTracker.closeAll(closedAt);
    voiceCoPresence.closeAll(closedAt);
    presenceSessions.closeAll(closedAt);
    // Ne jamais bloquer l'arrêt si la base ne répond pas.
    await Promise.race([
      Promise.all([
        activityService.flush(),
        phaethonService.flush(),
        progressService.flush(),
        automationService.flushStats(),
        automodService.flush(),
      ]),
      new Promise((resolve) => setTimeout(resolve, SHUTDOWN_FLUSH_TIMEOUT_MS)),
    ]);
    healthServer.stop();
    await client.destroy();
    // Only once disconnected: the next instance connects as soon as the lease is free.
    await lease.release();
    await storage.close();
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  if (!(await lease.acquire())) {
    return;
  }

  jobs = startJobs();
  roomSnapshots = tables ? startRoomSnapshots(tables.registry, storage.activityRoomStore) : undefined;

  // Vérification directe de l'état de l'IP vis-à-vis de Discord avant le login
  try {
    const gatewayProbe = await fetch("https://discord.com/api/v10/gateway/bot", {
      headers: { Authorization: `Bot ${config.discordToken}` },
    });
    logger.info("Discord Gateway probe", {
      status: gatewayProbe.status,
      retryAfter: gatewayProbe.headers.get("retry-after"),
      cfRay: gatewayProbe.headers.get("cf-ray"),
    });
  } catch (probeError) {
    logger.error("Discord Gateway probe failed", {
      error: probeError instanceof Error ? probeError.message : String(probeError),
    });
  }

  try {
    await client.login(config.discordToken);
  } catch (error) {
    jobs.stop();
    await roomSnapshots?.stop();
    healthServer.stop();
    await lease.release();
    await storage.close();
    throw error;
  }
}
