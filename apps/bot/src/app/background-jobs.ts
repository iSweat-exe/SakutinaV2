import { retentionCutoff, type ActivityService } from "@/domain/activity/activity-service.ts";
import type { VoiceSessionTracker } from "@/domain/activity/voice-session-tracker.ts";
import type { MemberService } from "@/domain/members/member-service.ts";
import type { ModerationService } from "@/domain/moderation/moderation-service.ts";
import type { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import type { PresenceSessions } from "@/domain/phaethon/presence-sessions.ts";
import type { VoiceCoPresence } from "@/domain/phaethon/voice-copresence.ts";
import type { AlertPoster } from "@/discord/alerts/alert-poster.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { MessageCache } from "@/domain/community/message-cache.ts";
import type { SpamWindow } from "@/domain/moderation/automod.ts";
import type { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { TelemetryService } from "@/domain/telemetry/telemetry-service.ts";
import { forEachConcurrent, GUILD_JOB_CONCURRENCY } from "@/shared/concurrency.ts";
import { logger } from "@/shared/logger.ts";
import type { AutomodService } from "@/domain/moderation/automod-service.ts";

const FLUSH_INTERVAL_MS = 60_000;
const PURGE_INTERVAL_MS = 6 * 60 * 60_000;
const ALERT_INTERVAL_MS = 30 * 60_000;
/** Délai entre deux relevés des demandes du panneau (lever un mute ou un bannissement). */
const PANEL_COMMAND_INTERVAL_MS = 5_000;
/** Délai entre deux passages des intérêts de la banque (versés une seule fois par jour et par serveur). */
const INTEREST_INTERVAL_MS = 30 * 60_000;
/** Délai entre deux passages des anniversaires de mariage (souhaités une seule fois par an et par mariage). */
const ANNIVERSARY_INTERVAL_MS = 60 * 60_000;
/** Délai entre deux retraits des rôles temporaires arrivés à échéance. */
const ROLE_EXPIRY_INTERVAL_MS = 30_000;
/** Délai entre deux tranches des attributions de rôles de masse. */
const MASS_ROLE_INTERVAL_MS = 5_000;
/** Délai entre deux passages des événements aléatoires (clôture des événements expirés, lancement de ceux qui sont dus). */
const EVENT_INTERVAL_MS = 30_000;
/** Délai entre deux passages de la progression (XP du vocal). */
const PROGRESS_INTERVAL_MS = 60_000;
const CHANGELOG_INTERVAL_MS = 5 * 60_000;
/** Délai entre deux balayages des lignes de pêche perdues. */
const PROFESSION_INTERVAL_MS = 30_000;
/** Délai entre deux relevés des délais échus et des automatisations planifiées des serveurs. */
const AUTOMATION_INTERVAL_MS = 10_000;
/** Délai entre deux relevés des échéances des tâches de l'équipe (une seule requête indexée, tous serveurs confondus). */
const TODO_REMINDER_INTERVAL_MS = 60_000;
/** Délai entre deux relectures du cours de l'action Nasdaq. */
const QUOTE_INTERVAL_MS = 10 * 60_000;
/** Délai entre deux relevés des giveaways échus et des anniversaires du jour (requêtes indexées, par lots). */
const ENGAGEMENT_INTERVAL_MS = 30_000;

type Dependencies = Readonly<{
  activityService: ActivityService;
  memberService: MemberService;
  voiceSessionTracker: VoiceSessionTracker;
  phaethonService: PhaethonService;
  moderationService: ModerationService;
  presenceSessions: PresenceSessions;
  voiceCoPresence: VoiceCoPresence;
  alerts: AlertPoster;
  /** Serveurs où le bot est présent (lu à chaque évaluation). */
  guildIds: () => readonly string[];
  sanctionService: SanctionService;
  spamWindow: SpamWindow;
  /** Writes the count of checked messages and purges the offences. */
  automodService: AutomodService;
  /** Copies en mémoire du journal de messages : celles de plus de 24 h sont effacées chaque minute. */
  messageCache: MessageCache;
  /** Exécute les demandes en attente écrites par le panneau. */
  runPanelCommands: () => Promise<void>;
  /** Verse les intérêts de la banque dus aujourd'hui, serveur par serveur. */
  payInterest: () => Promise<void>;
  /** Passage du dimanche : impôt sur la fortune, dividendes et impôt du casino, serveur par serveur. */
  runWeekly: () => Promise<void>;
  /** Efface les bougies de 15 min trop anciennes du cours de l'action Casino. */
  purgeCandles: () => Promise<number>;
  /** Souhaite les anniversaires de mariage du jour (message privé aux deux époux). */
  celebrateAnniversaries: () => Promise<number>;
  /** Retire les rôles temporaires arrivés à échéance. */
  expireRoles: () => Promise<number>;
  /** Fait avancer les attributions de rôles de masse (une tranche bornée par tick). */
  runMassRoles: () => Promise<void>;
  /** Attributions de masse terminées depuis plus de 7 jours. */
  purgeRoleJobs: () => Promise<number>;
  /** Daily counts of picked roles older than 30 days. */
  purgeRolePicks: () => Promise<number>;
  /** Relit le cours de l'action Nasdaq sur les sources gratuites. */
  refreshQuote: () => Promise<void>;
  /** Événements aléatoires : clôt ceux dont le délai est passé et lance ceux qui sont dus. */
  runRandomEvents: () => Promise<void>;
  /** Progression : XP du vocal, chaque minute. */
  runProgress: () => Promise<void>;
  /** Journal des nouveautés : annonce les versions manquantes aux serveurs qui l'ont ouvert. */
  runChangelog: () => Promise<void>;
  /** Efface l'XP par heure de plus de 30 jours et les budgets de récompenses passés. */
  purgeProgress: () => Promise<number>;
  /** Reprend les lignes de pêche dont le minuteur a été perdu. */
  sweepProfessions: () => Promise<void>;
  /** Efface les lignes de pêche terminées et les rapports de bug résolus depuis longtemps. */
  purgeProfessions: () => Promise<number>;
  /** Efface les boosts de la boutique expirés depuis plus d'un jour. */
  purgeShop: () => Promise<number>;
  /** Suggestions de plus de 30 jours (l'auteur gardé côté bot pour le délai et les abus). */
  purgeSuggestions: () => Promise<number>;
  /** Tickets fermés depuis plus de 30 jours. */
  purgeTickets: () => Promise<number>;
  /** Automatisations : reprend les délais échus, lance les automatisations planifiées, écrit leurs compteurs. */
  runAutomations: () => Promise<void>;
  /** Prévient en message privé le développeur assigné d'une tâche dont l'échéance approche (24 h, 1 h, dépassée). */
  runTodoReminders: () => Promise<number>;
  /** Exécutions d'automatisation en attente depuis plus de 24 h après leur échéance. */
  purgeAutomations: () => Promise<number>;
  /** Règle les giveaways échus (tirage, pièces, annonce) et souhaite les anniversaires du jour. */
  runEngagement: () => Promise<void>;
  /** Giveaways terminés ou annulés depuis plus de 30 jours. */
  purgeEngagement: () => Promise<number>;
  /** Raids clos depuis plus d'un an, demandes du panneau traitées depuis plus de 30 jours. */
  purgeRaids: () => Promise<number>;
  /** Incidents, restaurations et photos anti-nuke trop vieux. */
  purgeAntiNuke: () => Promise<number>;
  /** Preuves de vérification, faits de risque et liens de plus d'un an. */
  purgeVerification: () => Promise<number>;
  auditLog: AuditLog;
  /** Note chaque passage (durée, échec) pour la page /dev du panneau. */
  telemetry: TelemetryService;
}>;

/**
 * Tâches périodiques : écriture de l'activité (toutes les minutes, avec point
 * de contrôle du vocal) et purge de rétention (au démarrage puis toutes les 6 h).
 */
export function startBackgroundJobs(dependencies: Dependencies): Readonly<{ stop: () => void }> {
  const { telemetry } = dependencies;
  const timed =
    <T>(name: string, intervalMs: number, run: () => Promise<T>) =>
    () =>
      telemetry.job(name, intervalMs, run);
  const {
    activityService,
    memberService,
    voiceSessionTracker,
    phaethonService,
    moderationService,
    presenceSessions,
    voiceCoPresence,
    alerts,
    guildIds,
    sanctionService,
    spamWindow,
    automodService,
    messageCache,
    runPanelCommands,
    payInterest,
    runWeekly,
    purgeCandles,
    purgeRaids,
    purgeAntiNuke,
    purgeVerification,
    purgeSuggestions,
    purgeTickets,
    runAutomations,
    purgeAutomations,
    runTodoReminders,
    runEngagement,
    purgeEngagement,
    expireRoles,
    runMassRoles,
    purgeRoleJobs,
    purgeRolePicks,
    celebrateAnniversaries,
    purgeShop,
    runRandomEvents,
    refreshQuote,
    runProgress,
    runChangelog,
    purgeProgress,
    sweepProfessions,
    purgeProfessions,
    auditLog,
  } = dependencies;
  // The job wrapper already logged and recorded the failure.
  const swallow = () => undefined;
  const flush = timed("activity flush", FLUSH_INTERVAL_MS, async () => {
    const now = new Date();
    voiceSessionTracker.checkpoint(now);
    voiceCoPresence.checkpoint(now);
    presenceSessions.checkpoint(now);
    await activityService.flush();
    await phaethonService.flush();
    spamWindow.sweep(now.getTime());
    await automodService.flush();
    messageCache.sweep(now.getTime());
  });

  const evaluateAlerts = timed("alerts", ALERT_INTERVAL_MS, async () => {
    await forEachConcurrent(guildIds(), GUILD_JOB_CONCURRENCY, async (guildId) => {
      try {
        await alerts(guildId, await phaethonService.evaluateAlerts(guildId));
      } catch (error) {
        logger.error("Phaethon alert evaluation failed", {
          guildId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
  });

  const purge = timed("retention purge", PURGE_INTERVAL_MS, async () => {
    const now = new Date();
    const removed: Record<string, number> = {};
    const failures: string[] = [];
    // Each purge on its own: one that keeps failing must not stop the others from honouring their retention.
    const step = async (name: string, run: () => Promise<number>) => {
      try {
        removed[name] = await run();
      } catch (error) {
        failures.push(name);
        logger.error("Retention purge step failed", { step: name, error: error instanceof Error ? error.message : String(error) });
      }
    };

    await step("activityRows", () => activityService.purgeExpired(now));
    await step("automodRows", () => automodService.purgeExpired(now));
    await step("auditEvents", () => auditLog.purgeBefore(retentionCutoff(now)));
    // Les données de Phaéthon des membres partis partent avant leur fiche, qui sert à les retrouver.
    await step("phaethonDeparted", () => phaethonService.purgeDeparted());
    await step("phaethonRows", () => phaethonService.purgeExpired(now));
    await step("expiredWarnings", () => moderationService.purgeExpired(now));
    await step("closedSanctions", () => sanctionService.purgeExpired(now));

    // Without their profile, the departed members' Phaéthon data could no longer be found: kept for the next pass.
    if (!failures.includes("phaethonDeparted")) {
      await step("departedProfiles", () => memberService.purgeDeparted());
    }

    await step("marketCandles", purgeCandles);
    await step("raids", purgeRaids);
    await step("anti-nuke", purgeAntiNuke);
    await step("verifications", purgeVerification);
    await step("suggestions", purgeSuggestions);
    await step("tickets", purgeTickets);
    await step("automationRuns", purgeAutomations);
    await step("shopEffects", purgeShop);
    await step("progress", purgeProgress);
    await step("professions", purgeProfessions);
    await step("giveaways", purgeEngagement);
    await step("roleJobs", purgeRoleJobs);
    await step("rolePicks", purgeRolePicks);
    logger.info("Retention purge done", removed);

    // Recorded as a failed run on the /dev page.
    if (failures.length > 0) {
      throw new Error(`retention purge failed: ${failures.join(", ")}`);
    }
  });

  const flushTimer = setInterval(() => void flush().catch(swallow), FLUSH_INTERVAL_MS);
  const purgeTimer = setInterval(() => void purge().catch(swallow), PURGE_INTERVAL_MS);
  const alertTimer = setInterval(() => void evaluateAlerts().catch(swallow), ALERT_INTERVAL_MS);
  let panelBusy = false;
  const panelTimer = setInterval(() => {
    // Un relevé à la fois : un relevé lent n'est pas doublé par le suivant.
    if (panelBusy) {
      return;
    }

    panelBusy = true;
    timed("panel requests", PANEL_COMMAND_INTERVAL_MS, runPanelCommands)()
      .catch((error: unknown) => {
        logger.error("Panel command run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        panelBusy = false;
      });
  }, PANEL_COMMAND_INTERVAL_MS);
  // Les intérêts, puis le passage du dimanche : l'un après l'autre, jamais en même temps.
  const interest = timed("bank interest", INTEREST_INTERVAL_MS, payInterest);
  const weekly = timed("weekly run", INTEREST_INTERVAL_MS, runWeekly);
  const economyRun = () => interest().then(weekly, weekly).catch(swallow);
  let expiryBusy = false;
  const expiryTimer = setInterval(() => {
    if (expiryBusy) {
      return;
    }

    expiryBusy = true;
    timed("temporary roles", ROLE_EXPIRY_INTERVAL_MS, expireRoles)()
      .catch((error: unknown) => {
        logger.error("Temporary role expiry failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        expiryBusy = false;
      });
  }, ROLE_EXPIRY_INTERVAL_MS);
  // No busy flag: the runner itself never starts a server's slice twice, so a slow server does not delay the others.
  const massRoleTimer = setInterval(() => {
    timed("mass roles", MASS_ROLE_INTERVAL_MS, runMassRoles)().catch((error: unknown) => {
      logger.error("Mass role run failed", { error: error instanceof Error ? error.message : String(error) });
    });
  }, MASS_ROLE_INTERVAL_MS);
  let eventBusy = false;
  const eventTimer = setInterval(() => {
    if (eventBusy) {
      return;
    }

    eventBusy = true;
    timed("random events", EVENT_INTERVAL_MS, runRandomEvents)()
      .catch((error: unknown) => {
        logger.error("Random events run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        eventBusy = false;
      });
  }, EVENT_INTERVAL_MS);
  let progressBusy = false;
  const progressTimer = setInterval(() => {
    if (progressBusy) {
      return;
    }

    progressBusy = true;
    timed("voice xp", PROGRESS_INTERVAL_MS, runProgress)()
      .catch((error: unknown) => {
        logger.error("Progress run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        progressBusy = false;
      });
  }, PROGRESS_INTERVAL_MS);
  let automationBusy = false;
  const automationTimer = setInterval(() => {
    if (automationBusy) {
      return;
    }

    automationBusy = true;
    timed("automations", AUTOMATION_INTERVAL_MS, runAutomations)()
      .catch((error: unknown) => {
        logger.error("Automations run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        automationBusy = false;
      });
  }, AUTOMATION_INTERVAL_MS);
  let engagementBusy = false;
  const engagementTimer = setInterval(() => {
    if (engagementBusy) {
      return;
    }

    engagementBusy = true;
    timed("engagement", ENGAGEMENT_INTERVAL_MS, runEngagement)()
      .catch((error: unknown) => {
        logger.error("Engagement run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        engagementBusy = false;
      });
  }, ENGAGEMENT_INTERVAL_MS);
  let todoReminderBusy = false;
  const todoReminderTimer = setInterval(() => {
    if (todoReminderBusy) {
      return;
    }

    todoReminderBusy = true;
    timed("todo reminders", TODO_REMINDER_INTERVAL_MS, runTodoReminders)()
      .catch((error: unknown) => {
        logger.error("TODO reminders run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        todoReminderBusy = false;
      });
  }, TODO_REMINDER_INTERVAL_MS);
  let professionBusy = false;
  const professionTimer = setInterval(() => {
    if (professionBusy) {
      return;
    }

    professionBusy = true;
    timed("fishing sweep", PROFESSION_INTERVAL_MS, sweepProfessions)()
      .catch((error: unknown) => {
        logger.error("Fishing sweep failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        professionBusy = false;
      });
  }, PROFESSION_INTERVAL_MS);
  let changelogBusy = false;
  const changelogRun = () => {
    if (changelogBusy) {
      return;
    }

    changelogBusy = true;
    timed("changelog", CHANGELOG_INTERVAL_MS, runChangelog)()
      .catch((error: unknown) => {
        logger.error("Changelog run failed", { error: error instanceof Error ? error.message : String(error) });
      })
      .finally(() => {
        changelogBusy = false;
      });
  };
  const changelogTimer = setInterval(changelogRun, CHANGELOG_INTERVAL_MS);
  const quoteRun = () =>
    timed("market quote", QUOTE_INTERVAL_MS, refreshQuote)().catch((error: unknown) => {
      logger.error("Stock quote refresh failed", { error: error instanceof Error ? error.message : String(error) });
    });
  const quoteTimer = setInterval(() => void quoteRun(), QUOTE_INTERVAL_MS);
  const interestTimer = setInterval(() => void economyRun(), INTEREST_INTERVAL_MS);
  const anniversaryRun = () =>
    timed("anniversaries", ANNIVERSARY_INTERVAL_MS, celebrateAnniversaries)().catch((error: unknown) => {
      logger.error("Marriage anniversary run failed", { error: error instanceof Error ? error.message : String(error) });
    });
  const anniversaryTimer = setInterval(() => void anniversaryRun(), ANNIVERSARY_INTERVAL_MS);
  void purge().catch(swallow);
  void economyRun();
  void anniversaryRun();
  void quoteRun();
  // Une minute après le démarrage : le temps que le client voie ses serveurs.
  setTimeout(changelogRun, 60_000).unref();

  return {
    stop: () => {
      clearInterval(flushTimer);
      clearInterval(purgeTimer);
      clearInterval(alertTimer);
      clearInterval(panelTimer);
      clearInterval(interestTimer);
      clearInterval(expiryTimer);
      clearInterval(massRoleTimer);
      clearInterval(eventTimer);
      clearInterval(progressTimer);
      clearInterval(automationTimer);
      clearInterval(todoReminderTimer);
      clearInterval(engagementTimer);
      clearInterval(changelogTimer);
      clearInterval(professionTimer);
      clearInterval(quoteTimer);
      clearInterval(anniversaryTimer);
    },
  };
}
