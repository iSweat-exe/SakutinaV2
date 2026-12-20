import type { Client } from "discord.js";

import { formatCoins } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { ProgressNotice } from "@/domain/progress/progress-service.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.progress;

/** « **20 XP** et **50 pièces** » : ce qu'un cap rapporte. */
export function describeRewards(xp: number, coins: number, currency: string): string {
  return text.rewards([...(xp > 0 ? [text.rewardXp(xp)] : []), ...(coins > 0 ? [text.rewardCoins(formatCoins(coins, currency))] : [])]);
}

/**
 * Annonce un cap franchi (succès…) dans le salon des annonces du serveur, s'il en a choisi un. Sans salon, rien n'est
 * publié : le membre le voit dans ses commandes. Une erreur d'envoi est journalisée, jamais relancée.
 */
export function createNoticeAnnouncer(
  client: Client,
  context: Pick<HandlerContext, "progressService" | "guildService">,
): (notice: ProgressNotice) => void {
  return (notice) => {
    // A level-up is announced with the XP gain that caused it, not here.
    if (notice.kind === "level") {
      return;
    }

    void (async () => {
      const channelId = await context.progressService.announceChannel(notice.guildId);
      const channel = channelId ? client.guilds.cache.get(notice.guildId)?.channels.cache.get(channelId) : undefined;

      if (!channel?.isSendable()) {
        return;
      }

      const { currencyName } = await context.guildService.settings(notice.guildId);
      const texts = messages.progress;

      if (notice.kind === "community") {
        const name = texts.questTexts[notice.id as keyof typeof texts.questTexts]?.name ?? notice.id;
        const minted = notice.minted > 0 ? texts.questNotice.minted(formatCoins(notice.minted, currencyName)) : texts.questNotice.notMinted;

        await post(
          channel,
          createPanel({
            category: "profile",
            title: texts.questNotice.communityTitle,
            description: texts.questNotice.communityDone(name, minted, notice.contributors),
          }),
        );

        return;
      }

      const rewards = describeRewards(notice.xp, notice.coins, currencyName);
      const member = `<@${notice.memberId}>`;

      if (notice.kind === "job") {
        const job = texts.jobTexts[notice.id as keyof typeof texts.jobTexts]?.name ?? notice.id;

        await post(
          channel,
          createPanel({
            category: "profile",
            title: texts.jobs.notice.title,
            description: texts.jobs.notice.done(member, job, notice.level, rewards),
          }),
        );

        return;
      }

      if (notice.kind === "quest") {
        const name = texts.questTexts[notice.id as keyof typeof texts.questTexts]?.name ?? notice.id;

        await post(
          channel,
          createPanel({ category: "profile", title: texts.questNotice.title, description: texts.questNotice.done(member, name, rewards) }),
        );

        return;
      }

      const name = texts.achievementTexts[notice.id as keyof typeof texts.achievementTexts]?.name ?? notice.id;

      await post(
        channel,
        createPanel({ category: "profile", title: texts.achievementTitle, description: texts.achievementUnlocked(member, name, rewards) }),
      );
    })().catch((error: unknown) =>
      logger.warn("Could not announce a progress notice", {
        guildId: notice.guildId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  };
}
