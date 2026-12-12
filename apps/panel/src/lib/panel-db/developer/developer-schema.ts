/** The developer overview as `panel_dev_overview` returns it, and its validation (no I/O). */
export type DevGuild = Readonly<{
  id: string;
  name: string | null;
  icon: string | null;
  memberCount: number | null;
  joinedAt: string | null;
}>;

export type DevOverview = Readonly<{
  guilds: number;
  members: number;
  humans: number;
  /** Distinct people across all servers (someone on two servers counts once). */
  uniqueUsers: number;
  /** Servers the bot joined in the last 7 days. */
  guildsJoined7d: number;
  developers: number;
  /** When the bot last wrote its developer list; `null` if it never did. */
  developersSyncedAt: string | null;
  latestVersion: string | null;
  /** Needs-attention figures: errors in the last 24 h, background jobs that stopped running, database size, last heartbeat. */
  errors24h: number;
  jobsLate: number;
  dbBytes: number | null;
  lastHeartbeatAt: string | null;
  /** The newest servers the bot joined, newest first. */
  recentGuilds: ReadonlyArray<DevGuild>;
}>;

const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const optionalText = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

function parseDevGuild(value: unknown): DevGuild | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (typeof v.id !== "string" || !/^\d{5,25}$/.test(v.id)) {
    return null;
  }

  return {
    id: v.id,
    name: optionalText(v.name),
    icon: optionalText(v.icon),
    memberCount: typeof v.member_count === "number" ? v.member_count : null,
    joinedAt: optionalText(v.joined_at),
  };
}

/** `null` for anything that does not have the expected shape. */
export function parseDevOverview(value: unknown): DevOverview | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (
    !count(v.guilds) ||
    !count(v.members) ||
    !count(v.humans) ||
    !count(v.unique_users) ||
    !count(v.guilds_joined_7d) ||
    !count(v.developers) ||
    !Array.isArray(v.recent_guilds)
  ) {
    return null;
  }

  const recentGuilds = v.recent_guilds.map(parseDevGuild);

  if (recentGuilds.some((guild) => guild === null)) {
    return null;
  }

  return {
    guilds: v.guilds,
    members: v.members,
    humans: v.humans,
    uniqueUsers: v.unique_users,
    guildsJoined7d: v.guilds_joined_7d,
    developers: v.developers,
    developersSyncedAt: optionalText(v.developers_synced_at),
    latestVersion: optionalText(v.latest_version),
    errors24h: count(v.errors_24h) ? v.errors_24h : 0,
    jobsLate: count(v.jobs_late) ? v.jobs_late : 0,
    dbBytes: count(v.db_bytes) ? v.db_bytes : null,
    lastHeartbeatAt: optionalText(v.last_heartbeat_at),
    recentGuilds: recentGuilds as DevGuild[],
  };
}
