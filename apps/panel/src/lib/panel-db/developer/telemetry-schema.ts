/** The developer telemetry pages as the `panel_dev_*` functions return them, and their validation (no I/O). */
type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj | null => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Obj) : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

/** Parses every item with `one`; `null` if the value is not a list or one item is malformed. */
function list<T>(value: unknown, one: (item: Obj) => T | null): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const items: T[] = [];

  for (const raw of value) {
    const row = obj(raw);
    const parsed = row ? one(row) : null;

    if (parsed === null) {
      return null;
    }

    items.push(parsed);
  }

  return items;
}

export type ErrorSource = "command" | "component" | "event" | "job";
const SOURCES: ReadonlyArray<string> = ["command", "component", "event", "job"];

export type ErrorGroup = Readonly<{
  source: ErrorSource;
  name: string;
  message: string;
  count: number;
  lastAt: string | null;
  guilds: number;
}>;
export type ErrorRecent = Readonly<{ occurredAt: string; source: ErrorSource; name: string; guildId: string | null; message: string }>;
export type DayCount = Readonly<{ day: string; count: number }>;
export type DevErrors = Readonly<{ total24h: number; total7d: number; groups: ErrorGroup[]; recent: ErrorRecent[]; perDay: DayCount[] }>;

const source = (value: unknown): ErrorSource | null =>
  typeof value === "string" && SOURCES.includes(value) ? (value as ErrorSource) : null;

export function parseDevErrors(value: unknown): DevErrors | null {
  const v = obj(value);

  if (!v) {
    return null;
  }

  const groups = list(v.groups, (g) => {
    const kind = source(g.source);
    const name = text(g.name);
    const count = num(g.count);

    return kind && name && count !== null
      ? { source: kind, name, message: text(g.message) ?? "", count, lastAt: text(g.last_at), guilds: num(g.guilds) ?? 0 }
      : null;
  });
  const recent = list(v.recent, (r) => {
    const kind = source(r.source);
    const name = text(r.name);
    const at = text(r.occurred_at);

    return kind && name && at ? { occurredAt: at, source: kind, name, guildId: text(r.guild_id), message: text(r.message) ?? "" } : null;
  });
  const perDay = list(v.per_day ?? [], (d) => {
    const day = text(d.day);
    const count = num(d.count);

    return day && count !== null ? { day, count } : null;
  });
  const total24h = num(v.total_24h);
  const total7d = num(v.total_7d);

  return groups && recent && perDay && total24h !== null && total7d !== null ? { total24h, total7d, groups, recent, perDay } : null;
}

export type CommandUsage = Readonly<{ command: string; ok: number; failed: number; avgMs: number | null; lastUsed: string | null }>;
export type DevCommands = Readonly<{ commands: CommandUsage[]; perDay: Array<Readonly<{ day: string; ok: number; failed: number }>> }>;

export function parseDevCommands(value: unknown): DevCommands | null {
  const v = obj(value);

  if (!v) {
    return null;
  }

  const commands = list(v.commands, (c) => {
    const command = text(c.command);
    const ok = num(c.ok);
    const failed = num(c.failed);

    return command && ok !== null && failed !== null ? { command, ok, failed, avgMs: num(c.avg_ms), lastUsed: text(c.last_used) } : null;
  });
  const perDay = list(v.per_day ?? [], (d) => {
    const day = text(d.day);
    const ok = num(d.ok);
    const failed = num(d.failed);

    return day && ok !== null && failed !== null ? { day, ok, failed } : null;
  });

  return commands && perDay ? { commands, perDay } : null;
}

export type DevJob = Readonly<{
  job: string;
  intervalSeconds: number;
  lastFinishedAt: string | null;
  lastDurationMs: number | null;
  lastOk: boolean;
  lastError: string | null;
  runs: number;
  failures: number;
  late: boolean;
}>;

export function parseDevJobs(value: unknown): DevJob[] | null {
  const v = obj(value);

  return v
    ? list(v.jobs, (j) => {
        const job = text(j.job);
        const interval = num(j.interval_seconds);

        return job && interval !== null
          ? {
              job,
              intervalSeconds: interval,
              lastFinishedAt: text(j.last_finished_at),
              lastDurationMs: num(j.last_duration_ms),
              lastOk: j.last_ok === true,
              lastError: text(j.last_error),
              runs: num(j.runs) ?? 0,
              failures: num(j.failures) ?? 0,
              late: j.late === true,
            }
          : null;
      })
    : null;
}

export type DevUptime = Readonly<{
  firstHeartbeatAt: string | null;
  lastHeartbeatAt: string | null;
  downNow: boolean;
  uptime30d: number | null;
  days: Array<Readonly<{ day: string; uptime: number | null }>>;
  gaps: Array<Readonly<{ from: string; to: string; minutes: number }>>;
}>;

export function parseDevUptime(value: unknown): DevUptime | null {
  const v = obj(value);

  if (!v || typeof v.down_now !== "boolean") {
    return null;
  }

  const days = list(v.days ?? [], (d) => {
    const day = text(d.day);

    return day ? { day, uptime: num(d.uptime) } : null;
  });
  const gaps = list(v.gaps ?? [], (g) => {
    const from = text(g.from);
    const to = text(g.to);
    const minutes = num(g.minutes);

    return from && to && minutes !== null ? { from, to, minutes } : null;
  });

  return days && gaps
    ? {
        firstHeartbeatAt: text(v.first_heartbeat_at),
        lastHeartbeatAt: text(v.last_heartbeat_at),
        downNow: v.down_now,
        uptime30d: num(v.uptime_30d),
        days,
        gaps,
      }
    : null;
}

export type DevDatabase = Readonly<{
  dbBytes: number;
  limitBytes: number;
  lastHeartbeatAt: string | null;
  tables: Array<Readonly<{ name: string; bytes: number; rows: number }>>;
  history: Array<Readonly<{ day: string; bytes: number }>>;
}>;

export function parseDevDatabase(value: unknown): DevDatabase | null {
  const v = obj(value);
  const dbBytes = v ? num(v.db_bytes) : null;
  const limitBytes = v ? num(v.limit_bytes) : null;

  if (!v || dbBytes === null || limitBytes === null || limitBytes <= 0) {
    return null;
  }

  const tables = list(v.tables, (t) => {
    const name = text(t.name);
    const bytes = num(t.bytes);

    return name && bytes !== null ? { name, bytes, rows: num(t.rows) ?? 0 } : null;
  });
  const history = list(v.history, (h) => {
    const day = text(h.day);
    const bytes = num(h.bytes);

    return day && bytes !== null ? { day, bytes } : null;
  });

  return tables && history ? { dbBytes, limitBytes, lastHeartbeatAt: text(v.last_heartbeat_at), tables, history } : null;
}

export type DevGrowth = ReadonlyArray<Readonly<{ day: string; guilds: number; members: number; uniqueUsers: number }>>;

export function parseDevGrowth(value: unknown): DevGrowth | null {
  const v = obj(value);

  return v
    ? list(v.days, (d) => {
        const day = text(d.day);
        const guilds = num(d.guilds);
        const members = num(d.members);

        return day && guilds !== null && members !== null ? { day, guilds, members, uniqueUsers: num(d.unique_users) ?? 0 } : null;
      })
    : null;
}

export type SizeBucket = Readonly<{ guilds: number; members: number }>;
export type SizedGuild = Readonly<{
  id: string;
  name: string | null;
  icon: string | null;
  memberCount: number | null;
  joinedAt: string | null;
  lastActive: string | null;
}>;
export type DevGuilds = Readonly<{
  small: SizeBucket;
  medium: SizeBucket;
  large: SizeBucket;
  inactiveCount: number;
  largest: SizedGuild[];
  inactive: SizedGuild[];
}>;

const bucket = (value: unknown): SizeBucket | null => {
  const v = obj(value);
  const guilds = v ? num(v.guilds) : null;
  const members = v ? num(v.members) : null;

  return guilds !== null && members !== null ? { guilds, members } : null;
};

const sized = (g: Obj): SizedGuild | null => {
  const id = text(g.id);

  return id
    ? {
        id,
        name: text(g.name),
        icon: text(g.icon),
        memberCount: num(g.member_count),
        joinedAt: text(g.joined_at),
        lastActive: text(g.last_active),
      }
    : null;
};

export function parseDevGuilds(value: unknown): DevGuilds | null {
  const v = obj(value);

  if (!v) {
    return null;
  }

  const small = bucket(v.small);
  const medium = bucket(v.medium);
  const large = bucket(v.large);
  const largest = list(v.largest, sized);
  const inactive = list(v.inactive, sized);
  const inactiveCount = num(v.inactive_count);

  return small && medium && large && largest && inactive && inactiveCount !== null
    ? { small, medium, large, inactiveCount, largest, inactive }
    : null;
}

export type Saturation =
  | Readonly<{ kind: "unknown" }>
  | Readonly<{ kind: "stable" }>
  | Readonly<{ kind: "projected"; bytesPerDay: number; daysLeft: number; date: string }>;

const DAY_MS = 86_400_000;

/**
 * When the database will reach its limit, by a least-squares line through the daily sizes. `unknown` with fewer than 3
 * days of history, `stable` when the size is flat or shrinking. Pure: `now` is a parameter.
 */
export function projectSaturation(history: DevDatabase["history"], limitBytes: number, now: Date): Saturation {
  if (history.length < 3) {
    return { kind: "unknown" };
  }

  const points = history.map((point) => ({ x: Date.parse(`${point.day}T00:00:00Z`) / DAY_MS, y: point.bytes }));
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  const variance = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);

  if (variance === 0) {
    return { kind: "unknown" };
  }

  const slope = points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / variance;

  if (slope <= 0) {
    return { kind: "stable" };
  }

  const latest = points[points.length - 1]!.y;
  const daysLeft = Math.max(0, (limitBytes - latest) / slope);

  return {
    kind: "projected",
    bytesPerDay: slope,
    daysLeft,
    date: new Date(now.getTime() + daysLeft * DAY_MS).toISOString().slice(0, 10),
  };
}

export type ShardStatus = "ready" | "connecting" | "reconnecting" | "disconnected" | "idle";
const SHARD_STATUSES: ReadonlyArray<string> = ["ready", "connecting", "reconnecting", "disconnected", "idle"];

export type DevShard = Readonly<{
  shardId: number;
  status: ShardStatus;
  pingMs: number | null;
  guilds: number;
  members: number;
  disconnects: number;
  readyAt: string | null;
}>;
export type DevShards = Readonly<{ updatedAt: string | null; stale: boolean; shards: DevShard[] }>;

export function parseDevShards(value: unknown): DevShards | null {
  const v = obj(value);

  if (!v || typeof v.stale !== "boolean") {
    return null;
  }

  const shards = list(v.shards, (shard) => {
    const id = num(shard.shard_id);
    const status = text(shard.status);
    const guilds = num(shard.guilds);
    const members = num(shard.members);

    return id !== null && status !== null && SHARD_STATUSES.includes(status) && guilds !== null && members !== null
      ? {
          shardId: id,
          status: status as ShardStatus,
          pingMs: num(shard.ping_ms),
          guilds,
          members,
          disconnects: num(shard.disconnects) ?? 0,
          readyAt: text(shard.ready_at),
        }
      : null;
  });

  return shards ? { updatedAt: text(v.updated_at), stale: v.stale, shards } : null;
}
