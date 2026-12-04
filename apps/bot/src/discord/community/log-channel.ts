import type { AttachmentBuilder, Client } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import type { Panel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { LogCategory, MessageLogSettings } from "@/domain/community/community-types.ts";
import { logger } from "@/shared/logger.ts";

/** Le journal d'un serveur tel qu'il est ouvert : un salon est choisi. */
export type OpenLog = MessageLogSettings & { channelId: string };

const FLAGS: Readonly<Record<LogCategory, (settings: MessageLogSettings) => boolean>> = {
  members: (settings) => settings.logMembers,
  voice: (settings) => settings.logVoice,
  roles: (settings) => settings.logRoles,
  channels: (settings) => settings.logChannels,
  emojis: (settings) => settings.logEmojis,
};

/** Le journal du serveur, s'il est ouvert, avec un salon et au moins une catégorie ; sinon `null`. */
export async function openServerLog(context: HandlerContext, guildId: string): Promise<OpenLog | null> {
  const { messageLog } = await context.communityService.settings(guildId);
  const anything =
    messageLog.logEdits || messageLog.logDeletes || messageLog.logMembers || messageLog.logVoice || messageLog.logRoles || messageLog.logChannels || messageLog.logEmojis;

  if (!messageLog.enabled || !messageLog.channelId || !anything) {
    return null;
  }

  return { ...messageLog, channelId: messageLog.channelId };
}

/** Le journal, s'il est ouvert ET si cette catégorie y est cochée. */
export async function openCategory(context: HandlerContext, guildId: string, category: LogCategory): Promise<OpenLog | null> {
  const settings = await openServerLog(context, guildId);

  return settings && FLAGS[category](settings) ? settings : null;
}

/** Écrit un panneau dans le salon du journal. Le salon est celui de ce serveur : jamais un salon d'ailleurs. */
export async function publish(
  client: Client,
  guildId: string,
  channelId: string,
  panel: Panel,
  files: readonly AttachmentBuilder[] = [],
): Promise<void> {
  const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);

  if (!channel || !channel.isSendable()) {
    logger.warn("Log channel is not available", { guildId, channelId });

    return;
  }

  await post(channel, panel, files).catch((error: unknown) =>
    logger.warn("Could not write to the log channel", { guildId, error: error instanceof Error ? error.message : String(error) }),
  );
}
