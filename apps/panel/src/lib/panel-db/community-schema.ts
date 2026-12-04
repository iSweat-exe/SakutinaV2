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

/** The server log (its table and function keep the name of the message log it grew from): one channel, seven kinds of event. */
export type MessageLogSettings = Readonly<{
  enabled: boolean;
  channelId: string | null;
  logEdits: boolean;
  logDeletes: boolean;
  logMembers: boolean;
  logVoice: boolean;
  logRoles: boolean;
  logChannels: boolean;
  logEmojis: boolean;
}>;

/** The switches of the server log, in the order the page shows them. */
export const LOG_KINDS = ["logDeletes", "logEdits", "logMembers", "logVoice", "logRoles", "logChannels", "logEmojis"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

/** True when at least one kind of event is logged: the database refuses to open a log that logs nothing. */
export const logsSomething = (log: Pick<MessageLogSettings, LogKind>): boolean => LOG_KINDS.some((kind) => log[kind]);

export type Community = Readonly<{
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

function parseChannels(value: unknown): CommunityChannel[] | null {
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
  if (!isObject(value) || !isObject(value.suggestions) || !isObject(value.voice) || !isObject(value.message_log)) return null;

  const s = value.suggestions;
  const v = value.voice;
  const m = value.message_log;
  const textChannels = parseChannels(value.text_channels);
  const voiceChannels = parseChannels(value.voice_channels);
  const suggestionChannel = idOrNull(s.channel_id);
  const hub = idOrNull(v.hub_channel_id);
  const logChannel = idOrNull(m.channel_id);

  if (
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
    typeof m.log_edits !== "boolean" ||
    typeof m.log_deletes !== "boolean" ||
    typeof m.log_members !== "boolean" ||
    typeof m.log_voice !== "boolean" ||
    typeof m.log_roles !== "boolean" ||
    typeof m.log_channels !== "boolean" ||
    typeof m.log_emojis !== "boolean"
  ) {
    return null;
  }

  return {
    suggestions: { enabled: s.enabled, channelId: suggestionChannel, sent30d: s.sent_30d },
    voice: { enabled: v.enabled, hubChannelId: hub, nameTemplate: v.name_template, userLimit: v.user_limit, active: v.active },
    messageLog: {
      enabled: m.enabled,
      channelId: logChannel,
      logEdits: m.log_edits,
      logDeletes: m.log_deletes,
      logMembers: m.log_members,
      logVoice: m.log_voice,
      logRoles: m.log_roles,
      logChannels: m.log_channels,
      logEmojis: m.log_emojis,
    },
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
