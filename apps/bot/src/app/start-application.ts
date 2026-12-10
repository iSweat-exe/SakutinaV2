import type { AppConfig } from "@sakutina/config";
import { Events } from "discord.js";

import { ActivityService } from "@/domain/activity/activity-service.ts";
import { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import { VoiceSessionTracker } from "@/domain/activity/voice-session-tracker.ts";
import { ShopService } from "@/domain/shop/shop-service.ts";
import { combineEffects } from "@/domain/economy/economy-effects.ts";
import { MarriageEffects } from "@/domain/social/marriage-effects.ts";
import { MessageCache } from "@/domain/community/message-cache.ts";
import { CommunityService } from "@/domain/community/community-service.ts";
import { QuoteService } from "@/domain/market/quote-service.ts";
import { defaultQuoteSources } from "@/http/stock-sources.ts";
import { EventBoard } from "@/domain/community/event-board.ts";
import { createEventRunner } from "@/discord/community/random-events.ts";
import { SocialService } from "@/domain/social/social-service.ts";
import { randomNekosGif } from "@/shared/nekos-best.ts";
import { createRoleGateway } from "@/discord/shop/role-gateway.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { MemberService } from "@/domain/members/member-service.ts";
import { ModerationService } from "@/domain/moderation/moderation-service.ts";
import { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import { PhaethonTracker } from "@/domain/phaethon/phaethon-tracker.ts";
import { MAX_COPRESENCE_CHANNEL_SIZE } from "@/domain/phaethon/phaethon-rules.ts";
import { PresenceSessions } from "@/domain/phaethon/presence-sessions.ts";
import { VoiceCoPresence } from "@/domain/phaethon/voice-copresence.ts";
import { HealthService } from "@/domain/health/health-service.ts";
import { createAlertPoster, createChannelPoster } from "@/discord/alerts/alert-poster.ts";
import { createRaidGuard } from "@/discord/anti-raid/raid-guard.ts";
import { createAnniversaryNotifier } from "@/discord/social/anniversary-notifier.ts";
import { AntiRaidService } from "@/domain/anti-raid/anti-raid-service.ts";
import { createDiscordClient } from "@/discord/client.ts";
import { registerEvents } from "@/discord/events/index.ts";
import { createBotStatus } from "@/discord/status/bot-status.ts";
import { keepBotBioInSync } from "@/discord/status/bot-profile.ts";
import packageJson from "../../package.json" with { type: "json" };
import { publishCommands } from "@/discord/commands/publish.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { InviteTracker } from "@/discord/invites/invite-tracker.ts";
import { GuildSync } from "@/discord/guilds/guild-sync.ts";
import { GuildService } from "@/domain/guilds/guild-service.ts";
import { SpamWindow } from "@/domain/moderation/automod.ts";
import { closeAllGames, secureRandom } from "@/domain/casino/casino-rules.ts";
import { CasinoService } from "@/domain/casino/casino-service.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import { settleAllGames } from "@/discord/casino/blackjack-flow.ts";
import { createPanelCommandRunner } from "@/discord/moderation/panel-commands.ts";
import { startHealthServer } from "@/http/health-server.ts";
import { logger } from "@/shared/logger.ts";
import { createAnniversaryRunner } from "./anniversary-runner.ts";
import { startBackgroundJobs } from "./background-jobs.ts";
import { createInterestRunner } from "./interest-runner.ts";
import { createWeeklyRunner } from "./weekly-runner.ts";
import { createCardRenderer } from "./card-renderer.ts";
import { createStorage } from "./storage.ts";

const SHUTDOWN_FLUSH_TIMEOUT_MS = 8_000;

/** Assemble les dépendances, démarre les tâches de fond puis connecte le bot à Discord. */
export async function startApplication(config: AppConfig): Promise<void> {
  const storage = await createStorage(config);
  const client = createDiscordClient({ trackPresence: config.trackPresence });

  const activityTracker = new ActivityTracker();
  const activityService = new ActivityService(
    activityTracker,
    storage.activityStore,
    storage.memberStore,
  );
  const memberService = new MemberService(storage.memberStore);
  const voiceSessionTracker = new VoiceSessionTracker(
    (guildId, memberId, channelId, seconds, at) =>
      activityTracker.recordVoiceSeconds(guildId, memberId, channelId, seconds, at),
  );
  const moderationService = new ModerationService(storage.warningStore);
  const phaethonTracker = new PhaethonTracker();
  const phaethonService = new PhaethonService(
    phaethonTracker,
    storage.phaethonStore,
    activityService,
    memberService,
  );
  const presenceSessions = new PresenceSessions({
    status: (guildId, memberId, status, seconds, at) =>
      phaethonTracker.recordStatusSeconds(guildId, memberId, status, seconds, at),
    game: (guildId, memberId, name, kind, seconds, at) =>
      phaethonTracker.recordGameSeconds(guildId, memberId, name, kind, seconds, at),
  });
  const voiceCoPresence = new VoiceCoPresence(
    (guildId, memberId, otherId, seconds, at) =>
      phaethonTracker.recordInteraction(guildId, memberId, otherId, at, { voiceSeconds: seconds }),
    MAX_COPRESENCE_CHANNEL_SIZE,
  );
  const guildService = new GuildService(storage.guildStore);
  const guildSync = new GuildSync(guildService);
  const sanctionService = new SanctionService(storage.sanctionStore);
  const spamWindow = new SpamWindow();
  const alerts = createAlertPoster(client, guildService, async (guildId) => (await guildService.settings(guildId)).modules.phaethon);
  const healthService = new HealthService({
    environment: config.environment,
    isDiscordReady: () => client.isReady(),
    discordPing: () => client.ws.ping,
  });

  // La boutique accorde boosts et protections que l'économie respecte : elle lui est donnée comme source d'effets.
  const shopService = new ShopService(storage.shopStore, createRoleGateway(client));
  // Interactions, mariage et GIF. Le mariage accorde en plus un bonus à la récompense quotidienne : source d'effets de l'économie.
  const socialService = new SocialService(storage.socialStore, { random: (action) => randomNekosGif(action) });
  const communityService = new CommunityService(storage.communityStore);
  const messageCache = new MessageCache();
  const eventBoard = new EventBoard();
  const quoteService = new QuoteService(defaultQuoteSources(), storage.quoteStore);
  const economyService = new EconomyService(
    storage.economyStore,
    () => new Date(),
    Math.random,
    combineEffects(shopService, new MarriageEffects(storage.socialStore)),
  );
  const antiRaidService = new AntiRaidService(storage.raidStore, async (guildId) => (await guildService.settings(guildId)).antiRaid);
  const raidGuard = createRaidGuard({
    client,
    antiRaid: antiRaidService,
    sanctionService,
    auditLog: storage.auditLog,
    post: createChannelPoster(client, guildService),
  });
  const runModerationCommands = createPanelCommandRunner({ client, sanctionService, auditLog: storage.auditLog });

  const context: HandlerContext = {
    config,
    activityTracker,
    activityService,
    memberService,
    voiceSessionTracker,
    moderationService,
    phaethonTracker,
    phaethonService,
    presenceSessions,
    voiceCoPresence,
    alerts,
    auditLog: storage.auditLog,
    cardRenderer: createCardRenderer(),
    economyService,
    quoteService,
    shopService,
    socialService,
    communityService,
    eventBoard,
    messageCache,
    // Casino coupé : tous les jeux fermés ; chaque jeu garde son propre réglage pour la réouverture.
    casinoService: new CasinoService(economyService, secureRandom, async (guildId) => {
      const settings = await guildService.settings(guildId);
      return settings.modules.casino ? settings.casino : closeAllGames(settings.casino);
    }),
    healthService,
    inviteTracker: new InviteTracker(),
    guildService,
    guildSync,
    sanctionService,
    spamWindow,
    raidGuard,
  };

  const healthServer = startHealthServer(config, healthService);
  const jobs = startBackgroundJobs({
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
    messageCache,
    // Toutes les 5 s : demandes du panneau (modération, anti-raid) et fin des raids calmes depuis 2 minutes.
    runPanelCommands: async () => {
      await runModerationCommands();
      await raidGuard.runPanelCommands();
      await raidGuard.sweep();
    },
    purgeRaids: () => antiRaidService.purgeExpired(),
    purgeSuggestions: () => communityService.purgeSuggestions(new Date()),
    payInterest: createInterestRunner({ guildIds: () => [...client.guilds.cache.keys()], guildService, economyService }),
    runWeekly: createWeeklyRunner({ guildIds: () => [...client.guilds.cache.keys()], guildService, economyService }),
    purgeCandles: () => economyService.purgeCandles(),
    // Toutes les minutes : les rôles temporaires de la boutique arrivés à échéance sont retirés.
    expireShopRoles: () => shopService.expireRoles(),
    purgeShop: () => shopService.purgeExpired(),
    // Toutes les 30 s : événements aléatoires (pluies, défis, pendu) des serveurs qui les ont ouverts.
    // Toutes les 10 min : le cours de l'action Nasdaq est relu (au besoin, un échange le relit aussi).
    refreshQuote: async () => void (await quoteService.refresh()),
    runRandomEvents: createEventRunner({ client, communityService, guildService, board: eventBoard, guildIds: () => [...client.guilds.cache.keys()] }),
    // Chaque heure : les anniversaires de mariage du jour, en message privé aux deux époux.
    celebrateAnniversaries: createAnniversaryRunner({ socialService, notify: createAnniversaryNotifier(client) }),
    auditLog: storage.auditLog,
  });
  registerEvents(client, context);
  // Pastille « en ligne » et activité « Regarde … » qui tourne, dès que le client est prêt.
  const botStatus = createBotStatus();
  client.once(Events.ClientReady, (ready) => botStatus.start(ready));
  // La bio du bot (« À propos de moi ») se termine par son numéro de version, mis à jour à chaque nouvelle version.
  client.once(Events.ClientReady, (ready) => void keepBotBioInSync(ready, packageJson.version, config.gitCommit));
  // Les commandes sont publiées seules quand elles ont changé : un déploiement n'attend plus un `commands:register` manuel.
  // Un échec (limite de Discord, réseau) est seulement journalisé : le bot reste utilisable avec les commandes déjà publiées.
  if (config.registerCommandsOnStart) {
    client.once(Events.ClientReady, (ready) => {
      publishCommands({ rest: ready.rest, applicationId: ready.application.id, legacyGuildId: config.legacyGuildId }).then(
        (result) => logger.info("Slash commands checked", result),
        (error: unknown) => logger.warn("Could not publish the slash commands", { error: error instanceof Error ? error.message : String(error) }),
      );
    });
  }

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    logger.info("Shutdown signal received", { signal });
    jobs.stop();
    botStatus.stop();
    guildSync.stop();
    // Les mains de blackjack en cours sont terminées : aucune mise n'est perdue à l'arrêt.
    await settleAllGames(context).catch(() => undefined);
    const closedAt = new Date();
    voiceSessionTracker.closeAll(closedAt);
    voiceCoPresence.closeAll(closedAt);
    presenceSessions.closeAll(closedAt);
    // Ne jamais bloquer l'arrêt si la base ne répond pas.
    await Promise.race([
      Promise.all([activityService.flush(), phaethonService.flush()]),
      new Promise((resolve) => setTimeout(resolve, SHUTDOWN_FLUSH_TIMEOUT_MS)),
    ]);
    healthServer.stop();
    client.destroy();
    await storage.close();
    process.exit(0);
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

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
    healthServer.stop();
    await storage.close();
    throw error;
  }
}
