import type { RoleGrantStore, RoleJobStore } from "@/domain/roles/role-store.ts";
import { MemoryRoleGrantStore, MemoryRoleJobStore } from "@/database/in-memory/memory-role-store.ts";
import { PostgresRoleGrantStore, PostgresRoleJobStore } from "@/database/postgres/repositories/postgres-role-store.ts";
import type { ProfessionStore } from "@/domain/professions/profession-store.ts";
import { MemoryProfessionStore } from "@/database/in-memory/memory-profession-store.ts";
import { PostgresProfessionStore } from "@/database/postgres/repositories/postgres-profession-store.ts";
import type { BugStore } from "@/domain/bugs/bug-store.ts";
import { MemoryBugStore } from "@/database/in-memory/memory-bug-store.ts";
import { PostgresBugStore } from "@/database/postgres/repositories/postgres-bug-store.ts";
import type { EventPostStore } from "@/domain/community/event-post-store.ts";
import { MemoryEventPostStore } from "@/database/in-memory/memory-event-post-store.ts";
import { PostgresEventPostStore } from "@/database/postgres/repositories/postgres-event-post-store.ts";
import type { CosmeticStore } from "@/domain/casino/cosmetic-store.ts";
import { MemoryCosmeticStore } from "@/database/in-memory/memory-cosmetic-store.ts";
import { PostgresCosmeticStore } from "@/database/postgres/repositories/postgres-cosmetic-store.ts";
import type { ActivityRoomStore } from "@/domain/casino/activity-room-store.ts";
import { MemoryActivityRoomStore } from "@/database/in-memory/memory-activity-room-store.ts";
import { PostgresActivityRoomStore } from "@/database/postgres/repositories/postgres-activity-room-store.ts";
import type { TelemetryStore } from "@/domain/telemetry/telemetry-store.ts";
import { MemoryTelemetryStore } from "@/database/in-memory/memory-telemetry-store.ts";
import { PostgresTelemetryStore } from "@/database/postgres/repositories/postgres-telemetry-store.ts";
import type { DeveloperStore } from "@/domain/developers/developer-store.ts";
import type { TodoReminderStore } from "@/domain/developers/todo-reminders.ts";
import { MemoryTodoReminderStore } from "@/database/in-memory/memory-todo-reminder-store.ts";
import { PostgresTodoReminderStore } from "@/database/postgres/repositories/postgres-todo-reminder-store.ts";
import { MemoryDeveloperStore } from "@/database/in-memory/memory-developer-store.ts";
import { PostgresDeveloperStore } from "@/database/postgres/repositories/postgres-developer-store.ts";
import type { ChangelogStore } from "@/domain/changelog/changelog-store.ts";
import { MemoryChangelogStore } from "@/database/in-memory/memory-changelog-store.ts";
import { PostgresChangelogStore } from "@/database/postgres/repositories/postgres-changelog-store.ts";
import type { InviteStore } from "@/domain/invites/invite-store.ts";
import { MemoryInviteStore } from "@/database/in-memory/memory-invite-store.ts";
import { PostgresInviteStore } from "@/database/postgres/repositories/postgres-invite-store.ts";
import type { AutomationStore } from "@/domain/automation/automation-store.ts";
import { MemoryAutomationStore } from "@/database/in-memory/memory-automation-store.ts";
import { PostgresAutomationStore } from "@/database/postgres/repositories/postgres-automation-store.ts";
import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import { MemoryToolsStore } from "@/database/in-memory/memory-tools-store.ts";
import { PostgresToolsStore } from "@/database/postgres/repositories/postgres-tools-store.ts";
import type { EngagementStore } from "@/domain/engagement/engagement-store.ts";
import { MemoryEngagementStore } from "@/database/in-memory/memory-engagement-store.ts";
import { PostgresEngagementStore } from "@/database/postgres/repositories/postgres-engagement-store.ts";
import type { AppConfig } from "@sakutina/config";

import { MemoryActivityStore } from "@/database/in-memory/memory-activity-store.ts";
import { MemoryAuditLog } from "@/database/in-memory/memory-audit-log.ts";
import { MemoryWarningStore } from "@/database/in-memory/memory-warning-store.ts";
import { MemoryPhaethonStore } from "@/database/in-memory/memory-phaethon-store.ts";
import { MemoryMemberStore } from "@/database/in-memory/memory-member-store.ts";
import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryShopStore } from "@/database/in-memory/memory-shop-store.ts";
import { MemoryCommunityStore } from "@/database/in-memory/memory-community-store.ts";
import { MemoryQuoteStore } from "@/database/in-memory/memory-quote-store.ts";
import { MemorySocialStore } from "@/database/in-memory/memory-social-store.ts";
import { MemoryGuildStore } from "@/database/in-memory/memory-guild-store.ts";
import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { MemoryRaidStore } from "@/database/in-memory/memory-raid-store.ts";
import { MemoryAntiNukeStore } from "@/database/in-memory/memory-anti-nuke-store.ts";
import { PostgresAntiNukeStore } from "@/database/postgres/repositories/postgres-anti-nuke-store.ts";
import type { AntiNukeStore } from "@/domain/anti-nuke/anti-nuke-store.ts";
import { connectPostgres } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresActivityStore } from "@/database/postgres/repositories/postgres-activity-store.ts";
import { PostgresAuditLog } from "@/database/postgres/repositories/postgres-audit-log.ts";
import { PostgresWarningStore } from "@/database/postgres/repositories/postgres-warning-store.ts";
import { PostgresPhaethonStore } from "@/database/postgres/repositories/postgres-phaethon-store.ts";
import { PostgresMemberStore } from "@/database/postgres/repositories/postgres-member-store.ts";
import { PostgresMemberFootprint } from "@/database/postgres/repositories/postgres-member-footprint.ts";
import { PostgresLeaseStore } from "@/database/postgres/repositories/postgres-lease-store.ts";
import { freeLease, type LeaseStore } from "@/domain/instance/lease-store.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { PostgresShopStore } from "@/database/postgres/repositories/postgres-shop-store.ts";
import { PostgresCommunityStore } from "@/database/postgres/repositories/postgres-community-store.ts";
import { PostgresQuoteStore } from "@/database/postgres/repositories/postgres-quote-store.ts";
import { PostgresSocialStore } from "@/database/postgres/repositories/postgres-social-store.ts";
import { PostgresGuildStore } from "@/database/postgres/repositories/postgres-guild-store.ts";
import { PostgresSanctionStore } from "@/database/postgres/repositories/postgres-sanction-store.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";
import { PostgresRaidStore } from "@/database/postgres/repositories/postgres-raid-store.ts";
import type { ActivityStore } from "@/domain/activity/activity-store.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { EconomyStore } from "@/domain/economy/economy-store.ts";
import type { ShopStore } from "@/domain/shop/shop-store.ts";
import type { CommunityStore } from "@/domain/community/community-store.ts";
import type { QuoteStore } from "@/domain/market/nasdaq.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import type { GuildStore } from "@/domain/guilds/guild-store.ts";
import type { SanctionStore } from "@/domain/moderation/sanction-store.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import type { RaidStore } from "@/domain/anti-raid/raid-store.ts";
import type { VerificationStore } from "@/domain/verification/verification-store.ts";
import { MemoryVerificationStore } from "@/database/in-memory/memory-verification-store.ts";
import { PostgresVerificationStore } from "@/database/postgres/repositories/postgres-verification-store.ts";
import type { WarningStore } from "@/domain/moderation/warning-store.ts";
import type { PhaethonStore } from "@/domain/phaethon/phaethon-store.ts";
import type { MemberStore } from "@/domain/members/member-store.ts";
import { unknownFootprint, type MemberFootprint } from "@/domain/members/member-footprint.ts";
import { logger } from "@/shared/logger.ts";
import { MemoryAutomodStore } from "@/database/in-memory/memory-automod-store.ts";
import { PostgresAutomodStore } from "@/database/postgres/repositories/postgres-automod-store.ts";
import type { AutomodStore } from "@/domain/moderation/automod-store.ts";

export type Storage = Readonly<{
  activityStore: ActivityStore;
  auditLog: AuditLog;
  /** Rôles temporaires et attributions de masse. */
  roleGrantStore: RoleGrantStore;
  roleJobStore: RoleJobStore;
  communityStore: CommunityStore;
  /** Dernier cours lu de l'action Nasdaq. */
  quoteStore: QuoteStore;
  economyStore: EconomyStore;
  guildStore: GuildStore;
  shopStore: ShopStore;
  /** Métiers interactifs (ferme, pêche) : accès, inventaire, parcelles, marché du serveur. */
  professionStore: ProfessionStore;
  bugStore: BugStore;
  socialStore: SocialStore;
  sanctionStore: SanctionStore;
  automodStore: AutomodStore;
  raidStore: RaidStore;
  antiNukeStore: AntiNukeStore;
  /** Portails de vérification anti-bot, preuves (IP et empreinte hachées) et faits de risque. */
  verificationStore: VerificationStore;
  progressStore: ProgressStore;
  changelogStore: ChangelogStore;
  developerStore: DeveloperStore;
  /** Tâches de l'équipe dont l'échéance approche (rappels en message privé). */
  todoReminderStore: TodoReminderStore;
  telemetryStore: TelemetryStore;
  activityRoomStore: ActivityRoomStore;
  cosmeticStore: CosmeticStore;
  eventPostStore: EventPostStore;
  /** Messages épinglés, anniversaires, starboard et giveaways. */
  engagementStore: EngagementStore;
  toolsStore: ToolsStore;
  /** Automatisations des serveurs : graphes écrits par le panneau, exécutions en attente d'un délai. */
  automationStore: AutomationStore;
  inviteStore: InviteStore;
  memberStore: MemberStore;
  memberFootprint: MemberFootprint;
  leaseStore: LeaseStore;
  phaethonStore: PhaethonStore;
  warningStore: WarningStore;
  close: () => Promise<void>;
}>;

/**
 * Choisit l'implémentation des stockages : PostgreSQL (migrations appliquées)
 * quand `DATABASE_URL` est définie, sinon la mémoire (développement seulement).
 */
export async function createStorage(config: AppConfig): Promise<Storage> {
  if (!config.databaseUrl) {
    logger.warn("DATABASE_URL not set: using in-memory storage (data lost on restart)");

    // La boutique écrit avec l'économie dans la même file : elle partage son stockage.
    const economyStore = new MemoryEconomyStore();

    return {
      activityStore: new MemoryActivityStore(),
      auditLog: new MemoryAuditLog(),
      roleGrantStore: new MemoryRoleGrantStore(),
      roleJobStore: new MemoryRoleJobStore(),
      communityStore: new MemoryCommunityStore(),
      quoteStore: new MemoryQuoteStore(),
      economyStore,
      shopStore: new MemoryShopStore(economyStore),
      professionStore: new MemoryProfessionStore(economyStore),
      bugStore: new MemoryBugStore(),
      socialStore: new MemorySocialStore(),
      guildStore: new MemoryGuildStore(),
      sanctionStore: new MemorySanctionStore(),
      automodStore: new MemoryAutomodStore(),
      raidStore: new MemoryRaidStore(),
      antiNukeStore: new MemoryAntiNukeStore(),
      verificationStore: new MemoryVerificationStore(),
      progressStore: new MemoryProgressStore(),
      changelogStore: new MemoryChangelogStore(),
      developerStore: new MemoryDeveloperStore(),
      todoReminderStore: new MemoryTodoReminderStore(),
      telemetryStore: new MemoryTelemetryStore(),
      activityRoomStore: new MemoryActivityRoomStore(),
      cosmeticStore: new MemoryCosmeticStore(),
      eventPostStore: new MemoryEventPostStore(),
      engagementStore: new MemoryEngagementStore(),
      toolsStore: new MemoryToolsStore(),
      automationStore: new MemoryAutomationStore(),
      inviteStore: new MemoryInviteStore(),
      memberStore: new MemoryMemberStore(),
      memberFootprint: unknownFootprint,
      leaseStore: freeLease,
      phaethonStore: new MemoryPhaethonStore(),
      warningStore: new MemoryWarningStore(),
      close: async () => undefined,
    };
  }

  const postgres = connectPostgres(config.databaseUrl, config.databasePoolMax);
  const applied = await migrate(postgres.db);
  logger.info("Database ready", { migrationsApplied: applied.length });

  return {
    activityStore: new PostgresActivityStore(postgres.db),
    auditLog: new PostgresAuditLog(postgres.db),
    roleGrantStore: new PostgresRoleGrantStore(postgres.db),
    roleJobStore: new PostgresRoleJobStore(postgres.db),
    communityStore: new PostgresCommunityStore(postgres.db),
    quoteStore: new PostgresQuoteStore(postgres.db),
    economyStore: new PostgresEconomyStore(postgres.db),
    shopStore: new PostgresShopStore(postgres.db),
    professionStore: new PostgresProfessionStore(postgres.db),
    bugStore: new PostgresBugStore(postgres.db),
    socialStore: new PostgresSocialStore(postgres.db),
    guildStore: new PostgresGuildStore(postgres.db),
    sanctionStore: new PostgresSanctionStore(postgres.db),
    automodStore: new PostgresAutomodStore(postgres.db),
    raidStore: new PostgresRaidStore(postgres.db),
    antiNukeStore: new PostgresAntiNukeStore(postgres.db),
    verificationStore: new PostgresVerificationStore(postgres.db),
    progressStore: new PostgresProgressStore(postgres.db),
    changelogStore: new PostgresChangelogStore(postgres.db),
    developerStore: new PostgresDeveloperStore(postgres.db),
    todoReminderStore: new PostgresTodoReminderStore(postgres.db),
    telemetryStore: new PostgresTelemetryStore(postgres.db),
    activityRoomStore: new PostgresActivityRoomStore(postgres.db),
    cosmeticStore: new PostgresCosmeticStore(postgres.db),
    eventPostStore: new PostgresEventPostStore(postgres.db),
    engagementStore: new PostgresEngagementStore(postgres.db),
    toolsStore: new PostgresToolsStore(postgres.db),
    automationStore: new PostgresAutomationStore(postgres.db),
    inviteStore: new PostgresInviteStore(postgres.db),
    memberStore: new PostgresMemberStore(postgres.db),
    memberFootprint: new PostgresMemberFootprint(postgres.db),
    leaseStore: new PostgresLeaseStore(postgres.db),
    phaethonStore: new PostgresPhaethonStore(postgres.db),
    warningStore: new PostgresWarningStore(postgres.db),
    close: () => postgres.close().catch(() => undefined),
  };
}
