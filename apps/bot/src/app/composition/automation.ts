import type { Client } from "discord.js";

import { createEffectRunner } from "@/discord/automation/effects.ts";
import type { VariableServices } from "@/discord/automation/variables.ts";
import type { AutomationContext } from "@/discord/handler-context.ts";
import { AutomationLimiter, OriginTracker } from "@/domain/automation/automation-guards.ts";
import { AutomationService } from "@/domain/automation/automation-service.ts";
import type { Storage } from "../storage.ts";

/** Automatisations des serveurs : le moteur, ses plafonds et les actions qu'il confie à Discord. */
export function composeAutomation(storage: Storage, client: Client, services: VariableServices): AutomationContext {
  const origins = new OriginTracker();

  return {
    automationService: new AutomationService(
      storage.automationStore,
      createEffectRunner(client, storage.auditLog, origins, services),
      origins,
      new AutomationLimiter(),
      Date.now,
      (guildId) => client.guilds.cache.has(guildId),
    ),
  };
}
