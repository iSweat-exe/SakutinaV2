"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { setRandomEvents, type RandomEventsChange } from "@/lib/panel-db/events/events";
import { EVENT_KINDS, EVENT_LIMITS, type RandomEvents } from "@/lib/panel-db/events/events-schema";

/** What the action answers: the new data, or why not. `message` is ready to show. */
export type EventsResult =
  | Readonly<{ ok: true; data: RandomEvents }>
  | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable"; message: string }>;

const CHANNEL = /^[0-9A-Za-z_-]{1,32}$/;

const invalid = (message: string): EventsResult => ({ ok: false, error: "invalid", message });
const inRange = (value: unknown, min: number, max: number) => typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

/** What the database says when it refuses a value, in words for the administrator. */
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/channel required/, "Choose a channel before turning random events on."],
  [/invalid channel/, "That channel is not available any more: the bot cannot use it. Reload the page."],
  [/nothing to run/, "Choose at least one kind of event."],
  [/invalid kind/, "One of the chosen kinds does not exist. Reload the page."],
  [/invalid interval/, `The delay is between ${EVENT_LIMITS.intervalMin} and ${EVENT_LIMITS.intervalMax} minutes.`],
  [/invalid money reward/, `The coin reward is between ${EVENT_LIMITS.moneyMin} and ${EVENT_LIMITS.moneyMax}.`],
  [/invalid xp reward/, `The XP reward is between ${EVENT_LIMITS.xpMin} and ${EVENT_LIMITS.xpMax}.`],
];

/** Saves the random events of a server: switch, channel, delay, kinds and rewards. */
export async function saveRandomEvents(guildId: string, change: RandomEventsChange): Promise<EventsResult> {
  const id = guildIdOrNotFound(guildId);

  if (
    typeof change?.enabled !== "boolean" ||
    !(change.channelId === null || (typeof change.channelId === "string" && CHANNEL.test(change.channelId))) ||
    !Array.isArray(change.kinds) ||
    !change.kinds.every((kind) => (EVENT_KINDS as readonly unknown[]).includes(kind))
  ) {
    return invalid("That value is out of range.");
  }

  if (!inRange(change.intervalMinutes, EVENT_LIMITS.intervalMin, EVENT_LIMITS.intervalMax)) {
    return invalid(`The delay is between ${EVENT_LIMITS.intervalMin} and ${EVENT_LIMITS.intervalMax} minutes.`);
  }

  if (!inRange(change.moneyReward, EVENT_LIMITS.moneyMin, EVENT_LIMITS.moneyMax)) {
    return invalid(`The coin reward is between ${EVENT_LIMITS.moneyMin} and ${EVENT_LIMITS.moneyMax}.`);
  }

  if (!inRange(change.xpReward, EVENT_LIMITS.xpMin, EVENT_LIMITS.xpMax)) {
    return invalid(`The XP reward is between ${EVENT_LIMITS.xpMin} and ${EVENT_LIMITS.xpMax}.`);
  }

  if (change.enabled && change.kinds.length === 0) {
    return invalid("Choose at least one kind of event.");
  }

  try {
    return { ok: true, data: await setRandomEvents(id, change) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden", message: "Your Discord account cannot change this server's random events." };
    }

    if (error instanceof PanelDataError && /invalid|required|nothing to run/.test(error.message)) {
      return invalid(REASONS.find(([pattern]) => pattern.test(error.message))?.[1] ?? "That value is out of range.");
    }

    return { ok: false, error: "unavailable", message: "The change could not be saved right now. Try again in a moment." };
  }
}
