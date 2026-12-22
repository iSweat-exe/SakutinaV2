import type { Client } from "discord.js";

import { createAntiNukeGuard } from "@/discord/anti-nuke/guard.ts";
import { createRaidGuard } from "@/discord/anti-raid/raid-guard.ts";
import type { ModerationContext } from "@/discord/handler-context.ts";
import { createPanelCommandRunner } from "@/discord/moderation/panel-commands.ts";
import { AntiNukeService } from "@/domain/anti-nuke/anti-nuke-service.ts";
import { createScheduledSanctionRunner } from "@/discord/moderation/scheduled-sanctions.ts";
import { AntiRaidService } from "@/domain/anti-raid/anti-raid-service.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";
import { SpamWindow } from "@/domain/moderation/automod.ts";
import { ModerationService } from "@/domain/moderation/moderation-service.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { CoreParts } from "./core.ts";
import type { Storage } from "../storage.ts";
import { AutomodService } from "@/domain/moderation/automod-service.ts";
import { createPatternEngine } from "../pattern-engine.ts";

/** Le contexte de modération, plus ce que `start-application` garde pour les tâches de fond (demandes du panneau, purge). */
export type ModerationParts = ModerationContext &
  Readonly<{
    antiRaidService: AntiRaidService;
    runModerationCommands: ReturnType<typeof createPanelCommandRunner>;
    /** Applies the scheduled sanctions that are due and lifts the expired temporary bans. */
    runScheduledSanctions: ReturnType<typeof createScheduledSanctionRunner>;
  }>;

/** Modération, sanctions, filtre de spam, anti-raid et anti-nuke. */
export function composeModeration(
  storage: Storage,
  client: Client,
  { guildService, postToChannel, config }: Pick<CoreParts, "guildService" | "postToChannel" | "config">,
): ModerationParts {
  const sanctionService = new SanctionService(storage.sanctionStore);
  const verificationService = new VerificationService(storage.verificationStore, config.verificationHashSalt);
  const antiRaidService = new AntiRaidService(storage.raidStore, async (guildId) => (await guildService.settings(guildId)).antiRaid);

  const antiNuke = createAntiNukeGuard({
    client,
    service: new AntiNukeService(storage.antiNukeStore),
    sanctionService,
    verificationService,
    auditLog: storage.auditLog,
    post: postToChannel,
  });

  return {
    antiNuke,
    moderationService: new ModerationService(storage.warningStore),
    sanctionService,
    spamWindow: new SpamWindow(),
    automodService: new AutomodService(storage.automodStore, createPatternEngine()),
    antiRaidService,
    verificationService,
    raidGuard: createRaidGuard({
      client,
      antiRaid: antiRaidService,
      sanctionService,
      auditLog: storage.auditLog,
      post: postToChannel,
      reportRisk: (guildId, userId, kind) => verificationService.report(guildId, userId, kind),
    }),
    runModerationCommands: createPanelCommandRunner({
      client,
      sanctionService,
      auditLog: storage.auditLog,
      onRemoval: (guild, moderatorId, targetId) => antiNuke.onDelegatedRemoval(guild, moderatorId, targetId, "member_ban"),
    }),
    runScheduledSanctions: createScheduledSanctionRunner({
      client,
      sanctionService,
      guildService,
      auditLog: storage.auditLog,
      onRemoval: (guild, moderatorId, targetId) => antiNuke.onDelegatedRemoval(guild, moderatorId, targetId, "member_ban"),
    }),
  };
}
