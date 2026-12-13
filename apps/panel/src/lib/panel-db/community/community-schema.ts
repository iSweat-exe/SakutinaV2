/** Shapes returned by `panel_community` (and by the `panel_set_*` functions that return it), and their validation (no I/O). */

/** The limits the database enforces; the forms use the same ones. */
export const COMMUNITY_LIMITS = { nameTemplateMax: 50, userLimitMax: 99 } as const;

export type CommunityChannel = Readonly<{ id: string; name: string; category: string | null }>;

export type SuggestionsSettings = Readonly<{ enabled: boolean; channelId: string | null; sent30d: number }>;

export type TempVoiceSettings = Readonly<{
  enabled: boolean;
  hubChannelId: string | null;
  /** `{user}` becomes the member's name. */
  nameTemplate: string;
  /** 0 = no limit. */
  userLimit: number;
  /** Temporary channels that exist right now. */
  active: number;
}>;

/** What the server log can post, one event each (the same list as the bot and the database: a value outside it is refused). */
export const LOG_EVENTS = [
  "message_delete",
  "message_edit",
  "member_join",
  "member_leave",
  "member_role_add",
  "member_role_remove",
  "voice_join",
  "voice_leave",
  "voice_move",
  "role_create",
  "role_update",
  "role_delete",
  "channel_create",
  "channel_update",
  "channel_delete",
  "emoji_create",
  "emoji_update",
  "emoji_delete",
] as const;

export type LogEvent = (typeof LOG_EVENTS)[number];

/** The server log (its table and function keep the name of the message log it grew from): one channel and the exact events posted. */
export type MessageLogSettings = Readonly<{ enabled: boolean; channelId: string | null; events: readonly LogEvent[] }>;

/** The events as the page groups them, with the words shown next to each switch. */
export const LOG_GROUPS: ReadonlyArray<
  Readonly<{ id: string; label: string; description: string; events: ReadonlyArray<Readonly<{ event: LogEvent; label: string }>> }>
> = [
  {
    id: "messages",
    label: "Messages",
    description:
      "Deleted messages are resent with their author and attachments; edits show the text before and after. Needs the bot's memory for 24 hours at most.",
    events: [
      { event: "message_delete", label: "Message deleted" },
      { event: "message_edit", label: "Message edited" },
    ],
  },
  {
    id: "members",
    label: "Members",
    description: "Arrivals, departures and roles given to or taken from a member.",
    events: [
      { event: "member_join", label: "Member joined" },
      { event: "member_leave", label: "Member left" },
      { event: "member_role_add", label: "Role given to a member" },
      { event: "member_role_remove", label: "Role taken from a member" },
    ],
  },
  {
    id: "voice",
    label: "Voice",
    description: "Temporary voice channels created by the bot are never announced.",
    events: [
      { event: "voice_join", label: "Joined a voice channel" },
      { event: "voice_leave", label: "Left a voice channel" },
      { event: "voice_move", label: "Switched voice channel" },
    ],
  },
  {
    id: "roles",
    label: "Roles",
    description: "Name, color, display and permissions added or removed.",
    events: [
      { event: "role_create", label: "Role created" },
      { event: "role_update", label: "Role edited" },
      { event: "role_delete", label: "Role deleted" },
    ],
  },
  {
    id: "channels",
    label: "Channels",
    description: "Name, category, topic, slowmode and permissions changed one by one.",
    events: [
      { event: "channel_create", label: "Channel created" },
      { event: "channel_update", label: "Channel edited" },
      { event: "channel_delete", label: "Channel deleted" },
    ],
  },
  {
    id: "emojis",
    label: "Emojis",
    description: "Emojis added, renamed or deleted.",
    events: [
      { event: "emoji_create", label: "Emoji added" },
      { event: "emoji_update", label: "Emoji renamed" },
      { event: "emoji_delete", label: "Emoji deleted" },
    ],
  },
];

const isLogEvent = (value: unknown): value is LogEvent => (LOG_EVENTS as readonly unknown[]).includes(value);

/** The events in the page's order, without duplicates. */
export const orderedEvents = (events: Iterable<LogEvent>): LogEvent[] => {
  const chosen = new Set(events);

  return LOG_EVENTS.filter((event) => chosen.has(event));
};

/** The infinite counter: on when it has a channel (the bot reads the previous message there, nothing is stored). */
export type CountingSettings = Readonly<{ enabled: boolean; channelId: string | null }>;

export type Community = Readonly<{
  counting: CountingSettings;
  suggestions: SuggestionsSettings;
  voice: TempVoiceSettings;
  messageLog: MessageLogSettings;
  /** Text channels the bot can write in. */
  textChannels: readonly CommunityChannel[];
  /** Voice channels the bot can see (empty when it lacks "Manage Channels" or "Move Members"). */
  voiceChannels: readonly CommunityChannel[];
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isString = (value: unknown): value is string => typeof value === "string";
const idOrNull = (value: unknown): string | null | undefined => (value === null ? null : isString(value) ? value : undefined);

export function parseChannels(value: unknown): CommunityChannel[] | null {
  if (!Array.isArray(value)) return null;

  const channels: CommunityChannel[] = [];

  for (const entry of value) {
    if (!isObject(entry) || !isString(entry.id) || !isString(entry.name)) return null;

    const category = idOrNull(entry.category ?? null);

    if (category === undefined) return null;

    channels.push({ id: entry.id, name: entry.name, category });
  }

  return channels;
}

/** Validates the JSON of `panel_community`; `null` for any other shape. */
export function parseCommunity(value: unknown): Community | null {
  if (
    !isObject(value) ||
    !isObject(value.suggestions) ||
    !isObject(value.voice) ||
    !isObject(value.message_log) ||
    !isObject(value.counting)
  )
    return null;

  const s = value.suggestions;
  const v = value.voice;
  const m = value.message_log;
  const k = value.counting;
  const textChannels = parseChannels(value.text_channels);
  const voiceChannels = parseChannels(value.voice_channels);
  const suggestionChannel = idOrNull(s.channel_id);
  const hub = idOrNull(v.hub_channel_id);
  const logChannel = idOrNull(m.channel_id);
  const countingChannel = idOrNull(k.channel_id);

  if (
    typeof k.enabled !== "boolean" ||
    countingChannel === undefined ||
    !textChannels ||
    !voiceChannels ||
    typeof s.enabled !== "boolean" ||
    suggestionChannel === undefined ||
    !isCount(s.sent_30d) ||
    typeof v.enabled !== "boolean" ||
    hub === undefined ||
    !isString(v.name_template) ||
    !isCount(v.user_limit) ||
    v.user_limit > COMMUNITY_LIMITS.userLimitMax ||
    !isCount(v.active) ||
    typeof m.enabled !== "boolean" ||
    logChannel === undefined ||
    !Array.isArray(m.events) ||
    !m.events.every(isLogEvent)
  ) {
    return null;
  }

  return {
    counting: { enabled: k.enabled, channelId: countingChannel },
    suggestions: { enabled: s.enabled, channelId: suggestionChannel, sent30d: s.sent_30d },
    voice: { enabled: v.enabled, hubChannelId: hub, nameTemplate: v.name_template, userLimit: v.user_limit, active: v.active },
    messageLog: { enabled: m.enabled, channelId: logChannel, events: orderedEvents(m.events) },
    textChannels,
    voiceChannels,
  };
}

/** Why a name template would be refused, in words for the administrator; `null` when it is fine. Same rules as the database. */
export function nameTemplateProblem(template: string): string | null {
  const trimmed = template.trim();

  // eslint-disable-next-line no-control-regex
  if (trimmed.length === 0 || trimmed.length > COMMUNITY_LIMITS.nameTemplateMax || /[\u0000-\u001f\u007f]/.test(template)) {
    return `A channel name is 1 to ${COMMUNITY_LIMITS.nameTemplateMax} characters, on one line.`;
  }

  return null;
}
