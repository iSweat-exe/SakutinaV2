/** Shape returned by `panel_dev_embed_samples`, and its validation (no I/O). */

export type DevEmbedGuild = Readonly<{
  guildId: string;
  name: string;
  /** Discord icon hash. */
  icon: string | null;
  memberCount: number;
  currency: string;
  displayName: string | null;
  username: string | null;
  /** Discord avatar hash of the caller. */
  avatar: string | null;
  joinedAt: string | null;
  xp: number;
  messages: number;
  voiceSeconds: number;
  /** `null` when the caller has no account on this server. */
  wallet: number | null;
  bank: number | null;
  /** Economy rank among the top 100, otherwise `null`. */
  rank: number | null;
  /** Level per profession id. */
  jobs: Readonly<Record<string, number>>;
}>;

/** The signed-in developer's own data, one entry per server the bot shares with them. */
export type DevEmbedSamples = Readonly<{ discordId: string | null; guilds: ReadonlyArray<DevEmbedGuild> }>;

const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const text = (value: unknown): value is string => typeof value === "string";
const optionalText = (value: unknown): value is string | null | undefined =>
  value === null || value === undefined || typeof value === "string";
const optionalCount = (value: unknown): value is number | null | undefined => value === null || value === undefined || count(value);

function parseGuild(value: unknown): DevEmbedGuild | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    !text(v.guild_id) ||
    !text(v.name) ||
    !text(v.currency) ||
    !count(v.member_count) ||
    !count(v.xp) ||
    !count(v.messages) ||
    !count(v.voice_seconds) ||
    !optionalText(v.icon) ||
    !optionalText(v.display_name) ||
    !optionalText(v.username) ||
    !optionalText(v.avatar) ||
    !optionalText(v.joined_at) ||
    !optionalCount(v.wallet) ||
    !optionalCount(v.bank) ||
    !optionalCount(v.rank) ||
    typeof v.jobs !== "object" ||
    v.jobs === null
  ) {
    return null;
  }

  const jobs: Record<string, number> = {};

  for (const [id, level] of Object.entries(v.jobs as Record<string, unknown>)) {
    if (!count(level)) {
      return null;
    }

    jobs[id] = level;
  }

  return {
    guildId: v.guild_id,
    name: v.name,
    icon: v.icon ?? null,
    memberCount: v.member_count,
    currency: v.currency,
    displayName: v.display_name ?? null,
    username: v.username ?? null,
    avatar: v.avatar ?? null,
    joinedAt: v.joined_at ?? null,
    xp: v.xp,
    messages: v.messages,
    voiceSeconds: v.voice_seconds,
    wallet: v.wallet ?? null,
    bank: v.bank ?? null,
    rank: v.rank ?? null,
    jobs,
  };
}

/** `null` for anything that does not have the expected shape. */
export function parseDevEmbedSamples(value: unknown): DevEmbedSamples | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (!optionalText(v.discord_id) || !Array.isArray(v.guilds)) {
    return null;
  }

  const guilds: DevEmbedGuild[] = [];

  for (const item of v.guilds as unknown[]) {
    const guild = parseGuild(item);

    if (!guild) {
      return null;
    }

    guilds.push(guild);
  }

  return { discordId: v.discord_id ?? null, guilds };
}
