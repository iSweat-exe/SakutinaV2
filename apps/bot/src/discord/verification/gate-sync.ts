import type { Client } from "discord.js";

import { renderGate } from "@/discord/verification/gate-message.ts";
import { post } from "@/discord/ui/replies.ts";
import type { VerificationService } from "@/domain/verification/verification-service.ts";
import { logger } from "@/shared/logger.ts";

const BATCH = 10;

/**
 * Publishes the gates created from the web panel, which has no access to Discord: it writes them `pending`, this pass posts
 * the message and records it. A channel the bot cannot write in marks the gate `failed`, which the panel shows.
 */
export async function syncVerificationGates(client: Client, service: VerificationService): Promise<void> {
  for (const gate of await service.gatesToPost(BATCH)) {
    try {
      const guild = client.guilds.cache.get(gate.guildId);
      const channel = guild
        ? (guild.channels.cache.get(gate.channelId) ?? (await guild.channels.fetch(gate.channelId).catch(() => null)))
        : null;

      if (!guild || !channel?.isSendable()) {
        await service.markGate(gate.id, "failed", null);
        continue;
      }

      const message = await post(channel, renderGate(gate, guild.name));
      await service.markGate(gate.id, "posted", message.id);
    } catch (error) {
      logger.warn("Could not publish a verification gate", {
        gateId: gate.id,
        error: error instanceof Error ? error.message : String(error),
      });
      await service.markGate(gate.id, "failed", null).catch(() => undefined);
    }
  }
}
