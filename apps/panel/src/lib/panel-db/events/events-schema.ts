import { parseChannels, type CommunityChannel } from "../community/community-schema";

/** Shape returned by `panel_random_events` (and `panel_set_random_events`), and its validation (no I/O). */

/** The kinds of event the bot can run (the same list as the bot and the database: a value outside it is refused). */
export const EVENT_KINDS = [
  "money_drop",
  "xp_drop",
  "math",
  "hangman",
  "unscramble",
  "riddle",
  "typing",
  "flag",
  "react",
  "quiz",
  "sequence",
] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** The limits the database enforces; the form uses the same ones. */
export const EVENT_LIMITS = { intervalMin: 15, intervalMax: 1440, moneyMin: 10, moneyMax: 5000, xpMin: 10, xpMax: 500 } as const;

/** What the page says about each kind. */
export const EVENT_INFO: Readonly<Record<EventKind, Readonly<{ label: string; description: string }>>> = {
  money_drop: { label: "Coin drop", description: "A button appears; the first member to click it takes the coins." },
  xp_drop: { label: "XP drop", description: "A button appears; the first member to click it earns the XP." },
  math: { label: "Math challenge", description: "A quick sum; the first correct answer in the channel wins the coins and half the XP." },
  hangman: { label: "Hangman", description: "Members type letters or the whole word; whoever completes it wins the coins and the XP." },
  unscramble: {
    label: "Word scramble",
    description: "A word comes with its letters shuffled; the first member to type it right wins the coins and half the XP.",
  },
  riddle: { label: "Riddle", description: "A riddle is posted; the first correct answer in the channel wins the coins and the XP." },
  flag: {
    label: "Guess the flag",
    description:
      "A country flag appears; the first member to type the country name wins the coins and half the XP. Accents and capitals don't matter.",
  },
  react: {
    label: "First to react",
    description: "The bot posts an emoji; the first member to react with it wins the coins and half the XP.",
  },
  quiz: {
    label: "Button quiz",
    description: "A question with four buttons, one try each; the first right answer wins the coins and the XP.",
  },
  sequence: {
    label: "Complete the sequence",
    description: "A number sequence; the first member to give the next number wins the coins and half the XP.",
  },
  typing: {
    label: "Typing race",
    description: "A short sentence to copy; the first member to type it exactly wins the coins and half the XP.",
  },
};

export type RandomEvents = Readonly<{
  enabled: boolean;
  channelId: string | null;
  /** Average minutes between two events; each one comes 75% to 125% of this after the last. */
  intervalMinutes: number;
  kinds: readonly EventKind[];
  moneyReward: number;
  xpReward: number;
  /** Members who have XP on this server. */
  xpMembers: number;
  /** Text channels the bot can write in. */
  textChannels: readonly CommunityChannel[];
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isKind = (value: unknown): value is EventKind => (EVENT_KINDS as readonly unknown[]).includes(value);
const inRange = (value: unknown, min: number, max: number): value is number => isCount(value) && value >= min && value <= max;

/** The kinds in the page's order, without duplicates. */
export const orderedKinds = (kinds: Iterable<EventKind>): EventKind[] => {
  const chosen = new Set(kinds);

  return EVENT_KINDS.filter((kind) => chosen.has(kind));
};

/** Validates the JSON of `panel_random_events`; `null` for any other shape. */
export function parseRandomEvents(value: unknown): RandomEvents | null {
  if (!isObject(value)) return null;

  const textChannels = parseChannels(value.text_channels);
  const channel = value.channel_id === null ? null : typeof value.channel_id === "string" ? value.channel_id : undefined;

  if (
    !textChannels ||
    channel === undefined ||
    typeof value.enabled !== "boolean" ||
    !inRange(value.interval_minutes, EVENT_LIMITS.intervalMin, EVENT_LIMITS.intervalMax) ||
    !Array.isArray(value.kinds) ||
    !value.kinds.every(isKind) ||
    !inRange(value.money_reward, EVENT_LIMITS.moneyMin, EVENT_LIMITS.moneyMax) ||
    !inRange(value.xp_reward, EVENT_LIMITS.xpMin, EVENT_LIMITS.xpMax) ||
    !isCount(value.xp_members)
  ) {
    return null;
  }

  return {
    enabled: value.enabled,
    channelId: channel,
    intervalMinutes: value.interval_minutes,
    kinds: orderedKinds(value.kinds),
    moneyReward: value.money_reward,
    xpReward: value.xp_reward,
    xpMembers: value.xp_members,
    textChannels,
  };
}

/** "every 45 minutes", "about every 2 hours": the delay in words. */
export function describeInterval(minutes: number): string {
  if (minutes < 60) return `${minutes} minutes`;

  const hours = minutes / 60;

  return Number.isInteger(hours) ? `${hours} ${hours === 1 ? "hour" : "hours"}` : `${Math.round(hours * 10) / 10} hours`;
}
