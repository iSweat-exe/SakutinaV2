import type { Client } from "discord.js";

import { createRaidGuard } from "@/discord/anti-raid/raid-guard.ts";
import type { ModerationContext } from "@/discord/handler-context.ts";
import { createPanelCommandRunner } from "@/discord/moderation/panel-commands.ts";
import { AntiRaidService } from "@/domain/anti-raid/anti-raid-service.ts";
import { VerificationService } from "@/domain/verification/verification-service.ts";
import { SpamWindow } from "@/domain/moderation/automod.ts";
import { ModerationService } from "@/domain/moderation/moderation-service.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { CoreParts } from "./core.ts";
import type { Storage } from "../storage.ts";

/** Le contexte de modération, plus ce que `start-application` garde pour les tâches de fond (demandes du panneau, purge). */
export type ModerationParts = ModerationContext &
  Readonly<{
    antiRaidService: AntiRaidService;
    runModerationCommands: ReturnType<typeof createPanelCommandRunner>;
  }>;

/** Modération, sanctions, filtre de spam et anti-raid. */
export function composeModeration(
  storage: Storage,
  client: Client,
  { guildService, postToChannel, config }: Pick<CoreParts, "guildService" | "postToChannel" | "config">,
): ModerationParts {
  const sanctionService = new SanctionService(storage.sanctionStore);
  const verificationService = new VerificationService(storage.verificationStore, config.verificationHashSalt);
  const antiRaidService = new AntiRaidService(storage.raidStore, async (guildId) => (await guildService.settings(guildId)).antiRaid);

  return {
    moderationService: new ModerationService(storage.warningStore),
    sanctionService,
    spamWindow: new SpamWindow(),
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
    runModerationCommands: createPanelCommandRunner({ client, sanctionService, auditLog: storage.auditLog }),
  };
}
