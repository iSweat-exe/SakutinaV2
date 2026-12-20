import type { Guild, GuildMember } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import type { EventContext } from "@/domain/automation/automation-types.ts";
import { levelOf } from "@/domain/community/xp.ts";
import { variablesIn, type VariableValues } from "@/domain/text/variables.ts";

/** What an empty variable shows when the text gives no `|default` of its own. */
export const READABLE_DEFAULTS: VariableValues = { name: "membre", job: "aucun", "user.job": "aucun" };

export type VariableServices = Pick<HandlerContext, "economyService" | "communityService" | "progressService">;

const DAY_MS = 86_400_000;
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const weekdayFormat = new Intl.DateTimeFormat("fr-FR", { weekday: "long", timeZone: "UTC" });

const text = (value: unknown, fallback = ""): string => (typeof value === "string" || typeof value === "number" ? String(value) : fallback);

/** Member variables read the Discord member; profile variables read the bot's services. Each group is fetched only when a name asks for it. */
const MEMBER_NAMES = ["name", "user.username", "user.avatar", "user.joined", "user.age", "user.roles"];
const PROFILE_NAMES = ["user.level", "user.xp", "user.balance", "user.bank", "user.streak", "user.job"];

async function memberOf(guild: Guild, id: string | null): Promise<GuildMember | null> {
  if (id === null) {
    return null;
  }

  return guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
}

/**
 * The values of the variables `templates` use, for one event. Every name the catalogue knows gets a readable default when its data
 * is missing (`0`, `aucun`, an empty text), so a message never shows a raw `{user.level}`; a name that is not in the catalogue is
 * not in the result and stays as typed.
 */
export async function resolveVariables(
  services: VariableServices,
  guild: Guild,
  event: EventContext,
  templates: readonly string[],
  now: Date = new Date(),
): Promise<VariableValues> {
  const wanted = new Set(templates.flatMap((template) => variablesIn(template)));
  const values: Record<string, string> = {};
  const { fields } = event;

  values.server = guild.name;
  values["server.members"] = String(guild.memberCount);
  values.count = String(guild.memberCount);
  values["server.boosts"] = String(guild.premiumSubscriptionCount ?? 0);
  values.date = dateFormat.format(now);
  values.time = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`;
  values.weekday = weekdayFormat.format(now);

  values.channel = event.channelId ? `<#${event.channelId}>` : "";
  values.keyword = text(fields.keyword);
  values.emoji = text(fields.emoji);
  values.level = text(fields.level, "0");
  values.previous_level = text(fields.previous_level, "0");
  values.quest = text(fields.quest_id);
  values.period = text(fields.period);
  values.amount = text(fields.amount, "0");
  values.balance = text(fields.balance, "0");
  values.minutes = text(fields.minutes, "0");
  values.members_in_channel = text(fields.members_in_channel, "0");
  values.days_in_server = text(fields.days_in_server, "0");

  const jobId = text(fields.job);

  values.job = jobId === "" ? "" : (messages.progress.jobTexts[jobId as keyof typeof messages.progress.jobTexts]?.name ?? jobId);
  values.user = event.memberId ? `<@${event.memberId}>` : "";
  values["user.id"] = event.memberId ?? "";

  const id = event.memberId;

  if (id !== null && MEMBER_NAMES.some((name) => wanted.has(name))) {
    const member = await memberOf(guild, id);
    const has = (name: string) => wanted.has(name);

    values.name = member?.displayName ?? "";

    if (has("user.username")) {
      values["user.username"] = member?.user.username ?? "";
    }

    if (has("user.avatar")) {
      values["user.avatar"] = member?.displayAvatarURL({ size: 256 }) ?? "";
    }

    if (has("user.joined")) {
      values["user.joined"] = member?.joinedAt ? dateFormat.format(member.joinedAt) : "";
    }

    if (has("user.age")) {
      values["user.age"] = member ? String(Math.max(0, Math.floor((now.getTime() - member.user.createdTimestamp) / DAY_MS))) : "0";
    }

    if (has("user.roles")) {
      values["user.roles"] = member ? String(Math.max(0, member.roles.cache.size - 1)) : "0";
    }
  }

  for (const name of MEMBER_NAMES) {
    values[name] ??= name === "user.age" || name === "user.roles" ? "0" : "";
  }

  for (const name of PROFILE_NAMES) {
    values[name] = name === "user.job" ? "" : "0";
  }

  if (id !== null && PROFILE_NAMES.some((name) => wanted.has(name))) {
    const wantsAccount = ["user.balance", "user.bank", "user.streak"].some((name) => wanted.has(name));
    const wantsXp = wanted.has("user.xp") || wanted.has("user.level");
    const [account, record, board] = await Promise.all([
      wantsAccount ? services.economyService.getAccount(guild.id, id) : null,
      wantsXp ? services.communityService.xp(guild.id, id) : null,
      wanted.has("user.job") ? services.progressService.jobBoard(guild.id, id) : null,
    ]);

    if (account) {
      values["user.balance"] = String(account.wallet);
      values["user.bank"] = String(account.bank);
      values["user.streak"] = String(account.dailyStreak);
    }

    if (record) {
      values["user.xp"] = String(record.xp);
      values["user.level"] = String(levelOf(record.xp));
    }

    const active = board?.jobs.find((job) => job.active);

    if (active) {
      values["user.job"] = messages.progress.jobTexts[active.def.id as keyof typeof messages.progress.jobTexts]?.name ?? active.def.id;
    }
  }

  return values;
}
