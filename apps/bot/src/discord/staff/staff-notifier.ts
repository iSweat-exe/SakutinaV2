import type { Client } from "discord.js";

import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { DeveloperService } from "@/domain/developers/developer-service.ts";
import type { StaffAlert, StaffNotifier } from "@/domain/telemetry/staff-alerts.ts";
import { logger } from "@/shared/logger.ts";

/** Sends each alert in private message to every developer of the bot. A closed inbox never blocks the others. */
export function createStaffNotifier(client: Client, developers: DeveloperService): StaffNotifier {
  const text = messages.staffAlerts;

  const panelOf = (alert: StaffAlert) => {
    switch (alert.kind) {
      case "database":
        return createPanel({
          category: "admin",
          tone: "danger",
          title: text.databaseTitle,
          description: text.database(alert.usedMb, alert.limitMb),
          footer: text.footer,
        });
      case "shard":
        return createPanel({
          category: "admin",
          tone: "danger",
          title: text.shardTitle,
          description: text.shard(alert.shardId, text.shardStates[alert.status], alert.minutes),
          footer: text.footer,
        });
      case "error":
        return createPanel({
          category: "admin",
          tone: "warning",
          title: text.errorTitle,
          description: text.error(alert.source, alert.name, alert.message, alert.guildId, alert.grouped),
          footer: text.footer,
        });
    }
  };

  return async (alert) => {
    if (!client.isReady()) {
      return;
    }

    const panel = panelOf(alert);

    for (const { discordId } of developers.list()) {
      try {
        await post(await (await client.users.fetch(discordId)).createDM(), panel);
      } catch (error) {
        logger.info("Could not send a staff alert", { error: error instanceof Error ? error.message : String(error) });
      }
    }
  };
}
