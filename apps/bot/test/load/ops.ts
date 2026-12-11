import type { CommandSpec } from "./discord-fakes.ts";

export type Op = Readonly<{
  name: string;
  spec: CommandSpec;
  admin?: boolean;
  /** Whether the command answers Discord before its database work (`deferReply`). */
  note?: string;
}>;

const c = (command: string, subcommand: string | null, options?: CommandSpec["options"], users?: CommandSpec["users"]): CommandSpec => ({
  command,
  subcommand,
  options,
  users,
});

/** The commands members actually run, grouped like a real server's traffic. */
export const OPS: Readonly<Record<string, Op>> = {
  "economy.balance": { name: "economy.balance", spec: c("economy", "balance") },
  "economy.work": { name: "economy.work", spec: c("economy", "work") },
  "economy.daily": { name: "economy.daily", spec: c("economy", "daily") },
  "economy.deposit": { name: "economy.deposit", spec: c("economy", "deposit", { amount: 100 }) },
  "economy.withdraw": { name: "economy.withdraw", spec: c("economy", "withdraw", { amount: 100 }) },
  "economy.history": { name: "economy.history", spec: c("economy", "history") },
  "economy.pay": { name: "economy.pay", spec: c("economy", "pay", { amount: 10 }, { member: "100001" }) },
  "casino.slots": { name: "casino.slots", spec: c("casino", "slots", { bet: 50 }) },
  "casino.coinflip": { name: "casino.coinflip", spec: c("casino", "coinflip", { bet: 50, side: "heads" }) },
  "casino.dice": { name: "casino.dice", spec: c("casino", "dice", { bet: 50, side: "over", chance: 50 }) },
  "casino.wheel": { name: "casino.wheel", spec: c("casino", "wheel", { bet: 50 }) },
  "casino.plinko": { name: "casino.plinko", spec: c("casino", "plinko", { bet: 50, risk: "medium" }) },
  "casino.roulette": { name: "casino.roulette", spec: c("casino", "roulette", { bet: 50, on: "red" }) },
  "market.view": { name: "market.view", spec: c("market", "view") },
  "shop.view": { name: "shop.view", spec: c("shop", "view") },
  "player.inventory": { name: "player.inventory", spec: c("player", "inventory") },
  "me.stats": { name: "me.stats", spec: c("me", "stats") },
  "me.xp": { name: "me.xp", spec: c("me", "xp") },
  "me.achievements": { name: "me.achievements", spec: c("me", "achievements") },
  "me.quests": { name: "me.quests", spec: c("me", "quests") },
  "server.leaderboard": { name: "server.leaderboard", spec: c("server", "leaderboard", { category: "economy" }) },
  "server.treasury": { name: "server.treasury", spec: c("server", "treasury") },
  "server.info": { name: "server.info", spec: c("server", "info") },
  "social.top": { name: "social.top", spec: c("social", "top") },
  "bot.help": { name: "bot.help", spec: c("bot", "help") },
  "info.ping": { name: "info.ping", spec: c("info", "ping") },
  "server.stats": { name: "server.stats", spec: c("server", "stats"), admin: true },
  "server.inactive": { name: "server.inactive", spec: c("server", "inactive"), admin: true },
  "server.channels": { name: "server.channels", spec: c("server", "channels"), admin: true },
  "phaethon.profile": { name: "phaethon.profile", spec: c("phaethon", "profile", undefined, { member: "100002" }), admin: true },
  "phaethon.activity": { name: "phaethon.activity", spec: c("phaethon", "activity"), admin: true },
};
