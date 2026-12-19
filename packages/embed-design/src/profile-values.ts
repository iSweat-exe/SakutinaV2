import type { DesignValues } from "./variables.ts";

/**
 * What the bot knows about one member, as plain numbers. The editor turns it into preview values with the same formatting
 * as the bot's resolvers (`apps/bot/src/discord/embeds/resolvers.ts`); a bot test keeps the two in step.
 */
export type ProfileFacts = Readonly<{
  username?: string;
  displayName?: string;
  /** Derived from the Discord id (a snowflake carries its creation time). */
  createdAt?: Date;
  joinedAt?: Date | null;
  serverName?: string;
  memberCount?: number;
  currency?: string;
  xp?: number;
  messages?: number;
  voiceSeconds?: number;
  /** Absent when the member has no account on the server. */
  wallet?: number | null;
  bank?: number | null;
  /** Rank among the top 100; `null` beyond. */
  rank?: number | null;
  /** Profession level by profession id. */
  jobs?: Readonly<Record<string, number>>;
}>;

const DISCORD_EPOCH_MS = 1_420_070_400_000;
const numberFormat = new Intl.NumberFormat("fr-FR");
const compactFormat = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** The moment a Discord account (or any snowflake id) was created, or `null` for something that is not an id. */
export function snowflakeDate(id: string): Date | null {
  return /^\d{15,25}$/.test(id) ? new Date(Number(BigInt(id) / BigInt(4_194_304)) + DISCORD_EPOCH_MS) : null;
}

/** Exact up to 9 999, then abbreviated with at most one decimal; plain spaces only (the engine font has no thin space). */
export function formatShort(value: number): string {
  return (Math.abs(value) < 10_000 ? numberFormat.format(value) : compactFormat.format(value)).replace(/[\s  ]/g, " ");
}

/** « 0 min », « 42 min », « 3 h 05 min ». */
export function formatVoiceTime(seconds: number): string {
  const totalMinutes = Math.floor(Math.max(0, seconds) / 60);
  const hours = Math.floor(totalMinutes / 60);

  return hours > 0 ? `${hours} h ${String(totalMinutes % 60).padStart(2, "0")} min` : `${totalMinutes} min`;
}

/** XP needed to reach a level: 100 × level². */
export const xpForLevel = (level: number): number => 100 * level * level;

/** Level of an XP total and the progress toward the next one (0 to 1). */
export function levelProgress(xp: number): Readonly<{ level: number; progress: number }> {
  let level = Math.floor(Math.sqrt(Math.max(xp, 0) / 100));

  while (xpForLevel(level + 1) <= xp) level += 1;
  while (level > 0 && xpForLevel(level) > xp) level -= 1;

  const needed = xpForLevel(level + 1) - xpForLevel(level);

  return { level, progress: needed > 0 ? (xp - xpForLevel(level)) / needed : 0 };
}

/** The values the facts determine; every variable the facts say nothing about is left out (callers keep their example). */
export function valuesFromFacts(facts: ProfileFacts): Pick<DesignValues, "text" | "ratios"> {
  const text: Record<string, string> = {};
  const ratios: Record<string, number> = {};
  const set = (name: string, value: string | undefined): void => {
    if (value !== undefined) text[name] = value;
  };

  set("member.username", facts.username);
  set("member.displayName", facts.displayName);
  set("member.createdAt", facts.createdAt ? dateFormat.format(facts.createdAt) : undefined);
  set("member.joinedAt", facts.joinedAt ? dateFormat.format(facts.joinedAt) : undefined);
  set("server.name", facts.serverName);
  set("server.memberCount", facts.memberCount === undefined ? undefined : formatShort(facts.memberCount));
  set("server.currency", facts.currency);

  if (facts.wallet !== undefined && facts.wallet !== null && facts.bank !== undefined && facts.bank !== null) {
    set("economy.wallet", formatShort(facts.wallet));
    set("economy.bank", formatShort(facts.bank));
    set("economy.netWorth", formatShort(facts.wallet + facts.bank));
    set("economy.rank", facts.rank ? String(facts.rank) : "—");
  }

  if (facts.messages !== undefined) set("activity.messages", formatShort(facts.messages));

  if (facts.voiceSeconds !== undefined) {
    set("activity.voiceMinutes", formatShort(Math.floor(facts.voiceSeconds / 60)));
    set("activity.voiceTime", formatVoiceTime(facts.voiceSeconds));
  }

  if (facts.xp !== undefined) {
    const { level, progress } = levelProgress(facts.xp);

    set("activity.level", formatShort(level));
    set("activity.xp", formatShort(facts.xp));
    set("activity.xpNext", formatShort(xpForLevel(level + 1)));
    ratios["activity.progress"] = progress;
  }

  for (const [id, level] of Object.entries(facts.jobs ?? {})) {
    set(`jobs.${id}.level`, formatShort(level));
  }

  return { text, ratios };
}
