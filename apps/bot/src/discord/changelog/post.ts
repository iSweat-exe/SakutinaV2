import type { Client } from "discord.js";

import type { ChangelogEntry } from "@/domain/changelog/entries.ts";
import { changelogPanel } from "@/discord/commands/bot/changelog-panel.ts";
import { post } from "@/discord/ui/replies.ts";

/**
 * Publie une version dans le salon choisi. Renvoie `false` si le salon n'existe plus ou n'accepte pas le bot : le
 * service rend alors la réservation et réessaiera.
 */
export function createChangelogSender(client: Client): (guildId: string, channelId: string, entry: ChangelogEntry) => Promise<boolean> {
  return async (guildId, channelId, entry) => {
    const channel = client.guilds.cache.get(guildId)?.channels.cache.get(channelId);

    if (!channel?.isSendable()) {
      return false;
    }

    await post(channel, changelogPanel(entry, { announce: true }));

    return true;
  };
}
