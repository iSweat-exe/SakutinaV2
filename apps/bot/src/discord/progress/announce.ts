import type { SendableChannels } from "discord.js";

import { formatCoins } from "@/discord/formatting.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { XpGain } from "@/domain/progress/progress-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.progress;

/** Annonce dans le salon chaque niveau franchi ; une erreur d'envoi est journalisée et ne gêne jamais le gain. */
export async function announceLevelUps(channel: SendableChannels, memberId: string, gain: XpGain, currencyName: string): Promise<void> {
  for (const levelUp of gain.levelUps) {
    const member = `<@${memberId}>`;
    const description =
      levelUp.coins > 0
        ? text.levelUpCoins(member, levelUp.level, formatCoins(levelUp.coins, currencyName))
        : text.levelUp(member, levelUp.level);

    await post(channel, createPanel({ category: "profile", title: text.levelUpTitle, description })).catch((error: unknown) =>
      logger.warn("Could not announce a level up", { error: error instanceof Error ? error.message : String(error) }),
    );
  }
}
