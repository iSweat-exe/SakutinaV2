import { MessageFlags, type Client } from "discord.js";

import { giveawayCancelledPanel, giveawayEndedPanel } from "@/discord/engagement/giveaway-panels.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel, type Panel } from "@/discord/ui/panels.ts";
import { postMentioning } from "@/discord/ui/replies.ts";
import type { Giveaway } from "@/domain/engagement/engagement-types.ts";
import type { GiveawayResult } from "@/domain/engagement/engagement-service.ts";
import { logger } from "@/shared/logger.ts";

async function editGiveawayMessage(client: Client, giveaway: Giveaway, panel: Panel): Promise<void> {
  if (!giveaway.messageId) {
    return;
  }

  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);

  if (!channel?.isTextBased()) {
    return;
  }

  await channel.messages
    .edit(giveaway.messageId, { components: [...panel.components], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } })
    .catch((error: unknown) => {
      logger.warn("Could not edit the giveaway message", {
        giveawayId: giveaway.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

/** Un giveaway est réglé : le message d'origine passe en « terminé » et les gagnants sont félicités (eux seuls sont mentionnés). */
export async function announceSettled(client: Client, { giveaway, paid }: GiveawayResult): Promise<void> {
  await editGiveawayMessage(client, giveaway, giveawayEndedPanel(giveaway, paid));

  if (giveaway.winnerIds.length === 0) {
    return;
  }

  await announceWinners(client, giveaway, giveaway.winnerIds);
}

export async function announceWinners(client: Client, giveaway: Giveaway, winners: readonly string[]): Promise<void> {
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);

  if (!channel?.isSendable()) {
    return;
  }

  const panel = createPanel({
    category: "community",
    tone: "success",
    title: messages.engagement.giveaway.endedTitle,
    description: messages.engagement.giveaway.announce(winners, giveaway.prize),
    footer: messages.engagement.giveaway.footer,
  });

  await postMentioning(channel, panel, winners).catch((error: unknown) => {
    logger.warn("Could not announce the giveaway winners", {
      giveawayId: giveaway.id,
      error: error instanceof Error ? error.message : String(error),
    });
  });
}

export async function announceCancelled(client: Client, giveaway: Giveaway): Promise<void> {
  await editGiveawayMessage(client, giveaway, giveawayCancelledPanel(giveaway));
}
