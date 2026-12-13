"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { setCounting, setMessageLog, setSuggestions, setTempVoice } from "@/lib/panel-db/community/community";
import {
  COMMUNITY_LIMITS,
  LOG_EVENTS,
  nameTemplateProblem,
  type Community,
  type CountingSettings,
  type MessageLogSettings,
  type SuggestionsSettings,
  type TempVoiceSettings,
} from "@/lib/panel-db/community/community-schema";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";

/** What every community action answers: the new data, or why not. `message` is ready to show. */
export type CommunityResult<T> =
  Readonly<{ ok: true; data: T }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

const CHANNEL = /^[0-9A-Za-z_-]{1,32}$/;

const invalid = (message: string): CommunityResult<never> => ({ ok: false, error: "invalid", message });
const isChannel = (value: unknown): value is string | null => value === null || (typeof value === "string" && CHANNEL.test(value));

/** What the database says when it refuses a value, in words for the administrator. */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/channel required/, "Choose a channel before turning this on."],
  [/invalid channel/, "That channel is not available any more: the bot cannot use it. Reload the page."],
  [/invalid name template/, `A channel name is 1 to ${COMMUNITY_LIMITS.nameTemplateMax} characters, on one line.`],
  [/invalid user limit/, `The member limit is between 0 and ${COMMUNITY_LIMITS.userLimitMax}.`],
  [/nothing to log/, "Choose at least one event to log."],
  [/invalid event/, "One of the chosen events does not exist. Reload the page."],
];

async function run<T>(work: () => Promise<T>): Promise<CommunityResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's community tools." };
    }

    if (error instanceof PanelDataError && /invalid|required|nothing to log/.test(error.message)) {
      return invalid(REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "That value is out of range.");
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}

/** Opens or closes suggestions and sets their channel. */
export async function saveSuggestions(
  guildId: string,
  change: Pick<SuggestionsSettings, "enabled" | "channelId">,
): Promise<CommunityResult<Community>> {
  const id = guildIdOrNotFound(guildId);

  return typeof change?.enabled === "boolean" && isChannel(change.channelId)
    ? run(() => setSuggestions(id, change))
    : invalid("That value is out of range.");
}

/** Opens or closes temporary voice channels; sets their origin channel, name and member limit. */
export async function saveTempVoice(
  guildId: string,
  change: Pick<TempVoiceSettings, "enabled" | "hubChannelId" | "nameTemplate" | "userLimit">,
): Promise<CommunityResult<Community>> {
  const id = guildIdOrNotFound(guildId);

  if (typeof change?.enabled !== "boolean" || !isChannel(change.hubChannelId) || typeof change.nameTemplate !== "string") {
    return invalid("That value is out of range.");
  }

  if (!Number.isInteger(change.userLimit) || change.userLimit < 0 || change.userLimit > COMMUNITY_LIMITS.userLimitMax) {
    return invalid(`The member limit is between 0 and ${COMMUNITY_LIMITS.userLimitMax}.`);
  }

  const problem = nameTemplateProblem(change.nameTemplate);

  return problem ? invalid(problem) : run(() => setTempVoice(id, change));
}

/** Opens or closes the server log; sets its channel and what it logs. */
export async function saveMessageLog(guildId: string, change: MessageLogSettings): Promise<CommunityResult<Community>> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.enabled !== "boolean" ||
    !isChannel(change.channelId) ||
    !Array.isArray(change.events) ||
    !change.events.every((event) => (LOG_EVENTS as readonly unknown[]).includes(event))
  ) {
    return invalid("That value is out of range.");
  }

  return change.enabled && change.events.length === 0 ? invalid("Choose at least one event to log.") : run(() => setMessageLog(id, change));
}

/** Opens or closes the infinite counter and sets its channel. */
export async function saveCounting(guildId: string, change: CountingSettings): Promise<CommunityResult<Community>> {
  const id = guildIdOrNotFound(guildId);

  return typeof change?.enabled === "boolean" && isChannel(change.channelId)
    ? run(() => setCounting(id, change))
    : invalid("That value is out of range.");
}
