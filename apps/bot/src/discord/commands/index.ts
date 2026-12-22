import { ApplicationIntegrationType, InteractionContextType, type RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord.js";

import { activityCommand } from "@/discord/commands/administration/activity.ts";
import { healthCommand } from "@/discord/commands/administration/health.ts";
import { bugReportCommand } from "@/discord/commands/bug/report.ts";
import type { Command, CommandGroup } from "@/discord/commands/command.ts";
import { balanceCommand } from "@/discord/commands/economy/balance.ts";
import { dailyCommand } from "@/discord/commands/economy/daily.ts";
import { depositCommand } from "@/discord/commands/economy/deposit.ts";
import { historyCommand } from "@/discord/commands/economy/history.ts";
import { payCommand } from "@/discord/commands/economy/pay.ts";
import { withdrawCommand } from "@/discord/commands/economy/withdraw.ts";
import { workCommand } from "@/discord/commands/economy/work.ts";
import { blackjackCommand } from "@/discord/commands/casino/blackjack.ts";
import { coinflipCommand } from "@/discord/commands/casino/coinflip.ts";
import { desCommand } from "@/discord/commands/casino/des.ts";
import { diceCommand } from "@/discord/commands/casino/dice.ts";
import { pokerCommand } from "@/discord/commands/casino/poker.ts";
import { plinkoCommand } from "@/discord/commands/casino/plinko.ts";
import { wheelCommand } from "@/discord/commands/casino/wheel.ts";
import { rouletteCommand } from "@/discord/commands/casino/roulette.ts";
import { slotsCommand } from "@/discord/commands/casino/slots.ts";
import { alertsCommand } from "@/discord/commands/administration/alerts.ts";
import { avatarCommand } from "@/discord/commands/general/avatar.ts";
import { lockdownCommand } from "@/discord/commands/anti-raid/lockdown.ts";
import { pingCommand } from "@/discord/commands/general/ping.ts";
import { serverInfoCommand } from "@/discord/commands/general/serverinfo.ts";
import { treasuryCommand } from "@/discord/commands/general/treasury.ts";
import { unlockCommand } from "@/discord/commands/anti-raid/unlock.ts";
import { userInfoCommand } from "@/discord/commands/general/userinfo.ts";
import { jobChooseCommand } from "@/discord/commands/job/choose.ts";
import { jobInventoryCommand } from "@/discord/commands/job/inventory.ts";
import { jobListCommand } from "@/discord/commands/job/list.ts";
import { jobMarketCommand } from "@/discord/commands/job/market.ts";
import { jobPlayCommand } from "@/discord/commands/job/play.ts";
import { jobSellCommand } from "@/discord/commands/job/sell.ts";
import { buyCommand } from "@/discord/commands/market/buy.ts";
import { nasdaqBuyCommand, nasdaqCommand, nasdaqSellCommand } from "@/discord/commands/market/nasdaq.ts";
import { sellCommand } from "@/discord/commands/market/sell.ts";
import { viewCommand } from "@/discord/commands/market/view.ts";
import { banCommand } from "@/discord/commands/moderation/ban.ts";
import { kickCommand } from "@/discord/commands/moderation/kick.ts";
import { purgeCommand } from "@/discord/commands/moderation/purge.ts";
import { scheduledCommand } from "@/discord/commands/moderation/scheduled.ts";
import { tempbanCommand } from "@/discord/commands/moderation/tempban.ts";
import { tempmuteCommand } from "@/discord/commands/moderation/tempmute.ts";
import { timeoutCommand } from "@/discord/commands/moderation/timeout.ts";
import { unbanCommand } from "@/discord/commands/moderation/unban.ts";
import { untimeoutCommand } from "@/discord/commands/moderation/untimeout.ts";
import { unwarnCommand } from "@/discord/commands/moderation/unwarn.ts";
import { warnCommand } from "@/discord/commands/moderation/warn.ts";
import { warningsCommand } from "@/discord/commands/moderation/warnings.ts";
import { compareCommand } from "@/discord/commands/phaethon/compare.ts";
import { profileCommand } from "@/discord/commands/phaethon/profile.ts";
import { searchCommand } from "@/discord/commands/phaethon/search.ts";
import { watchlistCommand } from "@/discord/commands/phaethon/watchlist.ts";
import { cardCommand } from "@/discord/commands/profile/card.ts";
import { channelsCommand } from "@/discord/commands/tracking/channels.ts";
import { forgetMeCommand } from "@/discord/commands/tracking/forgetme.ts";
import { inactiveCommand } from "@/discord/commands/tracking/inactive.ts";
import { leaderboardCommand } from "@/discord/commands/tracking/leaderboard.ts";
import { serverStatsCommand } from "@/discord/commands/tracking/serverstats.ts";
import { statsCommand } from "@/discord/commands/tracking/stats.ts";
import { changelogCommand } from "@/discord/commands/bot/changelog.ts";
import { jobCommand } from "@/discord/commands/tracking/job.ts";
import { questsCommand } from "@/discord/commands/tracking/quests.ts";
import { achievementsCommand } from "@/discord/commands/tracking/achievements.ts";
import { xpCommand } from "@/discord/commands/tracking/xp.ts";
import { giftCommand } from "@/discord/commands/player/gift.ts";
import { inventoryCommand } from "@/discord/commands/player/inventory.ts";
import { useCommand } from "@/discord/commands/player/use.ts";
import { shopBuyCommand } from "@/discord/commands/shop/buy.ts";
import { shopSellCommand } from "@/discord/commands/shop/sell.ts";
import { shopViewCommand } from "@/discord/commands/shop/view.ts";
import { addItemCommand } from "@/discord/commands/shop-admin/add.ts";
import { editItemCommand } from "@/discord/commands/shop-admin/edit.ts";
import { giveCommand, takeCommand } from "@/discord/commands/shop-admin/give.ts";
import { removeItemCommand } from "@/discord/commands/shop-admin/remove.ts";
import { stockCommand } from "@/discord/commands/shop-admin/stock.ts";
import { interactCommands } from "@/discord/commands/interact/interact.ts";
import { divorceCommand } from "@/discord/commands/marry/divorce.ts";
import { proposeCommand } from "@/discord/commands/marry/propose.ts";
import { statusCommand } from "@/discord/commands/marry/status.ts";
import { helpCommand } from "@/discord/commands/bot/help.ts";
import { blockCommand } from "@/discord/commands/social/block.ts";
import { blockedCommand } from "@/discord/commands/social/blocked.ts";
import { privacyCommand } from "@/discord/commands/social/privacy.ts";
import { socialStatsCommand } from "@/discord/commands/social/stats.ts";
import { socialTopCommand } from "@/discord/commands/social/top.ts";
import { unblockCommand } from "@/discord/commands/social/unblock.ts";
import { nsfwCommands } from "@/discord/commands/nsfw/nsfw.ts";
import { countingOffCommand } from "@/discord/commands/counting/off.ts";
import { countingSetCommand } from "@/discord/commands/counting/set.ts";
import {
  birthdayConfigCommand,
  birthdayRemoveCommand,
  birthdaySetCommand,
  birthdayViewCommand,
} from "@/discord/commands/birthday/birthday.ts";
import {
  giveawayCancelCommand,
  giveawayEndCommand,
  giveawayRerollCommand,
  giveawayStartCommand,
} from "@/discord/commands/giveaway/giveaway.ts";
import { starboardOffCommand, starboardSetCommand } from "@/discord/commands/starboard/starboard.ts";
import { stickyRemoveCommand, stickySetCommand } from "@/discord/commands/sticky/sticky.ts";
import { configStartCommand } from "@/discord/commands/config/start.ts";
import { invitesShowCommand } from "@/discord/commands/invites/show.ts";
import { invitesTopCommand } from "@/discord/commands/invites/top.ts";
import { pollCreateCommand } from "@/discord/commands/poll/create.ts";
import { verificationCreateCommand } from "@/discord/commands/verification/create.ts";
import { ticketCloseCommand } from "@/discord/commands/ticket/close.ts";
import { ticketAddCommand, ticketRemoveCommand } from "@/discord/commands/ticket/members.ts";
import { ticketPanelCommand } from "@/discord/commands/ticket/panel.ts";
import { roleAllCommand } from "@/discord/commands/role/all.ts";
import { roleCancelCommand } from "@/discord/commands/role/cancel.ts";
import { roleGiveCommand } from "@/discord/commands/role/give.ts";
import { roleListCommand } from "@/discord/commands/role/list.ts";
import { roleMembersCommand } from "@/discord/commands/role/members.ts";
import { sendSuggestionCommand } from "@/discord/commands/suggestion/send.ts";
import { messages } from "@/discord/messages.ts";

/** Limite de Discord : sous-commandes par commande. */
export const MAX_SUBCOMMANDS = 25;

/**
 * Seule liste de commandes, rangée par section. Ajouter une commande = un fichier + une
 * ligne dans son groupe ; ajouter une section (`/casino`) = un groupe de plus.
 */
export const groups: readonly CommandGroup[] = [
  {
    name: "economy",
    description: messages.groups.economy,
    commands: [balanceCommand, workCommand, dailyCommand, depositCommand, withdrawCommand, historyCommand, payCommand],
  },
  {
    name: "casino",
    description: messages.groups.casino,
    commands: [
      slotsCommand,
      blackjackCommand,
      rouletteCommand,
      coinflipCommand,
      diceCommand,
      wheelCommand,
      plinkoCommand,
      desCommand,
      pokerCommand,
    ],
  },
  {
    name: "market",
    description: messages.groups.market,
    commands: [viewCommand, buyCommand, sellCommand, nasdaqCommand, nasdaqBuyCommand, nasdaqSellCommand],
  },
  {
    name: "shop",
    description: messages.groups.shop,
    commands: [shopViewCommand, shopBuyCommand, shopSellCommand],
  },
  {
    name: "player",
    description: messages.groups.player,
    commands: [inventoryCommand, useCommand, giftCommand],
  },
  {
    name: "interact",
    description: messages.groups.interact,
    commands: interactCommands,
    directMessages: true,
  },
  {
    name: "marry",
    description: messages.groups.marry,
    commands: [proposeCommand, divorceCommand, statusCommand],
    directMessages: true,
  },
  {
    name: "social",
    description: messages.groups.social,
    commands: [socialStatsCommand, socialTopCommand, privacyCommand, blockCommand, unblockCommand, blockedCommand],
    directMessages: true,
  },
  {
    name: "bot",
    description: messages.groups.bot,
    commands: [helpCommand, changelogCommand],
    directMessages: true,
  },
  {
    name: "suggestion",
    description: messages.groups.suggestion,
    commands: [sendSuggestionCommand],
  },
  {
    name: "nsfw",
    description: messages.groups.nsfw,
    commands: nsfwCommands,
  },
  {
    name: "shop-admin",
    description: messages.groups.shopAdmin,
    commands: [addItemCommand, editItemCommand, removeItemCommand, stockCommand, giveCommand, takeCommand],
  },
  {
    name: "me",
    description: messages.groups.me,
    commands: [statsCommand, xpCommand, achievementsCommand, questsCommand, jobCommand, cardCommand, forgetMeCommand],
  },
  {
    name: "info",
    description: messages.groups.info,
    commands: [userInfoCommand, avatarCommand, pingCommand],
  },
  {
    name: "server",
    description: messages.groups.server,
    commands: [
      serverInfoCommand,
      leaderboardCommand,
      channelsCommand,
      serverStatsCommand,
      inactiveCommand,
      healthCommand,
      treasuryCommand,
      lockdownCommand,
      unlockCommand,
      alertsCommand,
    ],
  },
  {
    name: "mod",
    description: messages.groups.mod,
    commands: [
      warnCommand,
      warningsCommand,
      unwarnCommand,
      timeoutCommand,
      untimeoutCommand,
      kickCommand,
      banCommand,
      unbanCommand,
      purgeCommand,
      tempmuteCommand,
      tempbanCommand,
      scheduledCommand,
    ],
  },
  {
    name: "role",
    description: messages.groups.role,
    commands: [roleAllCommand, roleMembersCommand, roleGiveCommand, roleCancelCommand, roleListCommand],
  },
  {
    name: "ticket",
    description: messages.groups.ticket,
    commands: [ticketPanelCommand, ticketCloseCommand, ticketAddCommand, ticketRemoveCommand],
  },
  {
    name: "verification",
    description: messages.groups.verification,
    commands: [verificationCreateCommand],
  },
  {
    name: "poll",
    description: messages.groups.poll,
    commands: [pollCreateCommand],
  },
  {
    name: "invites",
    description: messages.groups.invites,
    commands: [invitesShowCommand, invitesTopCommand],
  },
  {
    name: "counting",
    description: messages.groups.counting,
    commands: [countingSetCommand, countingOffCommand],
  },
  {
    name: "sticky",
    description: messages.groups.sticky,
    commands: [stickySetCommand, stickyRemoveCommand],
  },
  {
    name: "birthday",
    description: messages.groups.birthday,
    commands: [birthdaySetCommand, birthdayRemoveCommand, birthdayViewCommand, birthdayConfigCommand],
  },
  {
    name: "starboard",
    description: messages.groups.starboard,
    commands: [starboardSetCommand, starboardOffCommand],
  },
  {
    name: "giveaway",
    description: messages.groups.giveaway,
    commands: [giveawayStartCommand, giveawayEndCommand, giveawayRerollCommand, giveawayCancelCommand],
  },
  {
    name: "job",
    description: messages.groups.job,
    commands: [jobListCommand, jobChooseCommand, jobPlayCommand, jobInventoryCommand, jobMarketCommand, jobSellCommand],
  },
  {
    name: "bug",
    description: messages.groups.bug,
    commands: [bugReportCommand],
  },
  {
    name: "config",
    description: messages.groups.config,
    commands: [configStartCommand],
  },
  {
    name: "phaethon",
    description: messages.groups.phaethon,
    commands: [profileCommand, searchCommand, compareCommand, activityCommand, watchlistCommand],
  },
];

/** `casino`, `casino2`, `casino3`… : le nom de la n-ième part (0 pour la première) d'un groupe trop grand. */
export function chunkName(name: string, index: number): string {
  return index === 0 ? name : `${name}${index + 1}`;
}

type Part = Readonly<{ name: string; description: string; commands: readonly Command[]; directMessages: boolean }>;

/** Découpe chaque groupe en commandes Discord de 25 sous-commandes au plus. */
function parts(list: readonly CommandGroup[]): Part[] {
  return list.flatMap((group) => {
    const result: Part[] = [];

    for (let start = 0; start < group.commands.length; start += MAX_SUBCOMMANDS) {
      result.push({
        name: chunkName(group.name, start / MAX_SUBCOMMANDS),
        description: group.description,
        commands: group.commands.slice(start, start + MAX_SUBCOMMANDS),
        directMessages: group.directMessages === true,
      });
    }

    return result;
  });
}

const allParts = parts(groups);

/** Les commandes de premier niveau d'une liste de groupes, scindées à 25 sous-commandes. */
export function buildApplicationCommands(list: readonly CommandGroup[]): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  return parts(list).map((part) => ({
    name: part.name,
    description: part.description,
    options: part.commands.map((command) => command.definition),
    // Par défaut : sur un serveur où le bot est installé, jamais en message privé.
    contexts: part.directMessages
      ? [InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel]
      : [InteractionContextType.Guild],
    integration_types: part.directMessages
      ? [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall]
      : [ApplicationIntegrationType.GuildInstall],
  }));
}

/** La commande de premier niveau `section` fonctionne-t-elle hors serveur ? */
export function allowsDirectMessages(section: string): boolean {
  return allParts.find((part) => part.name === section)?.directMessages === true;
}

/** Les commandes de premier niveau à publier sur Discord. */
export function applicationCommands(): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  return buildApplicationCommands(groups);
}

/** Toutes les commandes, à plat (tests, contrôles). */
export const commands: readonly Command[] = groups.flatMap((group) => group.commands);

/** Retrouve la commande de `/section sous-commande`. */
export function findCommand(section: string, subcommand: string | null): Command | undefined {
  return allParts.find((part) => part.name === section)?.commands.find((command) => command.definition.name === subcommand);
}

/** Le chemin de chaque commande (« economy balance »), pour que celles que personne n'utilise apparaissent à zéro dans la page /dev. */
export function commandPaths(): string[] {
  return allParts.flatMap((part) => part.commands.map((command) => commandPath(part.name, command.definition.name)));
}

/** Le chemin lisible d'une commande (« economy balance »), pour les journaux. */
export function commandPath(section: string, subcommand: string | null): string {
  return subcommand ? `${section} ${subcommand}` : section;
}
