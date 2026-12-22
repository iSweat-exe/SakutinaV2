import type { Client, ClientEvents } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { logger } from "@/shared/logger.ts";
import { channelCreate } from "@/discord/events/channel-create.ts";
import { channelDelete } from "@/discord/events/channel-delete.ts";
import { channelUpdate } from "@/discord/events/channel-update.ts";
import { emojiCreate } from "@/discord/events/emoji-create.ts";
import { emojiDelete } from "@/discord/events/emoji-delete.ts";
import { emojiUpdate } from "@/discord/events/emoji-update.ts";
import { guildAuditLogEntryCreate } from "@/discord/events/guild-audit-log-entry-create.ts";
import { guildBanAdd } from "@/discord/events/guild-ban-add.ts";
import { guildBanRemove } from "@/discord/events/guild-ban-remove.ts";
import { guildCreate } from "@/discord/events/guild-create.ts";
import { guildDelete } from "@/discord/events/guild-delete.ts";
import { guildMemberAdd } from "@/discord/events/guild-member-add.ts";
import { guildMemberUpdate } from "@/discord/events/guild-member-update.ts";
import { guildMemberRemove } from "@/discord/events/guild-member-remove.ts";
import { guildUpdate } from "@/discord/events/guild-update.ts";
import { interactionCreate } from "@/discord/events/interaction-create.ts";
import { messageCreate } from "@/discord/events/message-create.ts";
import { messageDelete } from "@/discord/events/message-delete.ts";
import { messageDeleteBulk } from "@/discord/events/message-delete-bulk.ts";
import { messageReactionRemove } from "@/discord/events/message-reaction-remove.ts";
import { messageUpdate } from "@/discord/events/message-update.ts";
import { messageReactionAdd } from "@/discord/events/message-reaction-add.ts";
import { presenceUpdate } from "@/discord/events/presence-update.ts";
import { ready } from "@/discord/events/ready.ts";
import { roleCreate } from "@/discord/events/role-create.ts";
import { roleDelete } from "@/discord/events/role-delete.ts";
import { roleUpdate } from "@/discord/events/role-update.ts";
import { userUpdate } from "@/discord/events/user-update.ts";
import type { EventHandler } from "@/discord/events/types.ts";
import { voiceStateUpdate } from "@/discord/events/voice-state-update.ts";

/** Seule liste d'événements : ajouter un événement = un fichier + une ligne ici. */
export const events = [
  ready,
  messageCreate,
  messageUpdate,
  messageDelete,
  messageDeleteBulk,
  voiceStateUpdate,
  guildMemberAdd,
  guildMemberRemove,
  messageReactionAdd,
  guildMemberUpdate,
  userUpdate,
  presenceUpdate,
  interactionCreate,
  guildCreate,
  guildUpdate,
  guildDelete,
  roleCreate,
  roleUpdate,
  roleDelete,
  guildBanAdd,
  guildBanRemove,
  channelCreate,
  channelUpdate,
  channelDelete,
  emojiCreate,
  emojiUpdate,
  emojiDelete,
  messageReactionRemove,
  guildAuditLogEntryCreate,
] as const;

export function registerEvents(client: Client, context: HandlerContext): void {
  for (const event of events as readonly EventHandler[]) {
    const listener = async (...args: ClientEvents[keyof ClientEvents]) => {
      try {
        await (event.execute as (...a: unknown[]) => unknown)(context, ...args);
      } catch (error) {
        context.telemetry.recordError("event", event.name, error);
        logger.error("Event handler failed", {
          event: event.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };

    if (event.once) {
      client.once(event.name, listener);
    } else {
      client.on(event.name, listener);
    }
  }

  // [DEBUG]
  client.on("debug", (message) => {
    if (
      message.includes("429") ||
      message.includes("Session") ||
      message.includes("Connecting") ||
      message.includes("Identifying") ||
      message.includes("Gateway")
    ) {
      logger.info("Discord debug", { debug: message });
    }
  });

  client.on("error", (error) => {
    logger.error("Discord client error", { error: error.message });
  });

  client.rest.on("rateLimited", (info) => {
    logger.warn("Discord REST rate limited", {
      route: info.route,
      retryAfterMs: info.timeToReset,
      global: info.global,
    });
  });
}
