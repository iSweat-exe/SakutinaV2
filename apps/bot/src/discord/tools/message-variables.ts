import type { Message } from "discord.js";

import { formatCoins, formatNumber, formatVoiceTime } from "@/discord/formatting.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { progressOf } from "@/domain/community/xp.ts";
import {
  MESSAGE_VARIABLES,
  usedVariables,
  type MessageVariableGroup,
  type MessageVariableName,
  type MessageVariableValues,
} from "@/domain/tools/message-variables.ts";
import { logger } from "@/shared/logger.ts";

type Loader = (context: HandlerContext, message: Message<true>) => Promise<MessageVariableValues>;

const loaders: Readonly<Record<MessageVariableGroup, Loader>> = {
  member: async (_context, message) => ({
    userMention: `<@${message.author.id}>`,
    userName: message.member?.displayName ?? message.author.displayName,
    userId: message.author.id,
  }),
  economy: async ({ economyService, guildService }, message) => {
    const [account, settings] = await Promise.all([
      economyService.getAccount(message.guildId, message.author.id),
      guildService.settings(message.guildId),
    ]);
    const coins = (amount: number) => formatCoins(amount, settings.currencyName);

    return { userBalance: coins(account.wallet), userBank: coins(account.bank), userTotal: coins(account.wallet + account.bank) };
  },
  progress: async ({ communityService }, message) => {
    const record = await communityService.xp(message.guildId, message.author.id);
    const xp = record?.xp ?? 0;

    return { userLevel: String(progressOf(xp).level), userXp: formatNumber(xp), userRank: record ? `#${record.rank}` : "—" };
  },
  activity: async ({ activityService }, message) => {
    const totals = await activityService.totalsForMember(message.guildId, message.author.id);

    return { userMessages: formatNumber(totals.messages), userVoice: formatVoiceTime(totals.voiceSeconds) };
  },
  invites: async ({ inviteService }, message) => {
    const stats = await inviteService.stats(message.guildId, message.author.id);

    return { userInvites: formatNumber(stats.present), userInvitesTotal: formatNumber(stats.joined) };
  },
  server: async ({ economyService, guildService }, message) => {
    const [pools, settings] = await Promise.all([economyService.pools(message.guildId), guildService.settings(message.guildId)]);

    return {
      serverName: message.guild.name,
      serverMembers: formatNumber(message.guild.memberCount),
      serverReserve: formatCoins(pools.reserve, settings.currencyName),
      channelMention: `<#${message.channelId}>`,
    };
  },
};

/**
 * Les valeurs des variables que ce texte utilise, et seulement elles (une réponse sans variable ne coûte rien). Un groupe
 * dont la lecture échoue est ignoré : ses variables restent écrites telles quelles plutôt que de bloquer la réponse.
 */
export async function resolveVariables(context: HandlerContext, message: Message<true>, template: string): Promise<MessageVariableValues> {
  const wanted = new Set<MessageVariableName>(usedVariables(template));
  const groups = new Set(MESSAGE_VARIABLES.filter((variable) => wanted.has(variable.name)).map((variable) => variable.group));
  const values: Partial<Record<MessageVariableName, string>> = {};

  for (const group of groups) {
    try {
      Object.assign(values, await loaders[group](context, message));
    } catch (error) {
      logger.warn("Could not read message variables", { group, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return values;
}
