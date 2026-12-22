/** Shape returned by `panel_anti_nuke`, and its validation (no I/O). */

export const LIMIT_KEYS = ["channels", "roles", "members", "webhooks", "bots"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export const PART_KEYS = ["channels", "roles", "bans", "server"] as const;
export type PartKey = (typeof PART_KEYS)[number];

/** Same bounds as the database (migration 0083). */
export const LIMIT_RANGE = { min: 1, max: 20 } as const;
export const MAX_TRUSTED = 25;

export type ResponseMode = "strip" | "ban";

export type AntiNukeSettings = Readonly<{
  enabled: boolean;
  response: ResponseMode;
  autoRestore: boolean;
  parts: Readonly<Record<PartKey, boolean>>;
  limits: Readonly<Record<LimitKey, number>>;
  trustedIds: ReadonlyArray<string>;
}>;

export type SettingsPatch = Partial<AntiNukeSettings>;

export type Person = Readonly<{ id: string; name: string | null }>;

export const STATES = ["restoring", "restored", "partly_restored", "not_stopped", "stopped"] as const;
export type IncidentState = (typeof STATES)[number];

export type LogEntry = Readonly<{ at: string; code: string; data: Readonly<Record<string, unknown>> }>;

export type Incident = Readonly<{
  id: string;
  trigger: string;
  openedAt: string;
  stoppedAt: string;
  state: IncidentState;
  actor: Readonly<{ name: string | null; bot: boolean; outcome: string }> | null;
  actors: number;
  counts: Readonly<Record<string, number>>;
  log: ReadonlyArray<LogEntry>;
}>;

export type RequestAction = "snapshot" | "restore";

export type AntiNuke = Readonly<{
  generatedAt: string;
  /** Only the owner of the Discord server may change anything; other administrators read. */
  isOwner: boolean;
  settings: AntiNukeSettings;
  missingPermissions: ReadonlyArray<string>;
  trusted: ReadonlyArray<Person>;
  candidates: ReadonlyArray<Readonly<{ id: string; name: string; bot: boolean }>>;
  snapshot: Readonly<{ takenAt: string; channels: number; roles: number }> | null;
  stopped30d: number;
  restored30d: number;
  restoring: boolean;
  pending: Readonly<{ action: RequestAction; requestedAt: string }> | null;
  lastFailure: Readonly<{ action: RequestAction; error: string | null; at: string }> | null;
  incidents: ReadonlyArray<Incident>;
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;
const isDate = (value: unknown): value is string => typeof value === "string" && !Number.isNaN(Date.parse(value));
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";
const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isResponse = (value: unknown): value is ResponseMode => value === "strip" || value === "ban";
const isRequest = (value: unknown): value is RequestAction => value === "snapshot" || value === "restore";
const isLimit = (value: unknown): value is number => isCount(value) && value >= LIMIT_RANGE.min && value <= LIMIT_RANGE.max;
const isMemberId = (value: unknown): value is string => typeof value === "string" && /^\d{5,25}$/.test(value);

/** Every entry parsed, or null as soon as one is off-shape. */
function every<T>(value: unknown, parse: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: T[] = [];
  for (const entry of value) {
    const item = parse(entry);
    if (item === null) return null;
    parsed.push(item);
  }
  return parsed;
}

function parseSettings(v: unknown, trustedIds: string[]): AntiNukeSettings | null {
  if (!isObject(v) || !isBoolean(v.enabled) || !isResponse(v.response) || !isBoolean(v.auto_restore)) return null;
  const { restore_channels: channels, restore_roles: roles, restore_bans: bans, restore_server: server } = v;
  if (!isBoolean(channels) || !isBoolean(roles) || !isBoolean(bans) || !isBoolean(server)) return null;
  const limits = {} as Record<LimitKey, number>;
  for (const key of LIMIT_KEYS) {
    const value = v[`limit_${key}`];
    if (!isLimit(value)) return null;
    limits[key] = value;
  }
  return {
    enabled: v.enabled,
    response: v.response,
    autoRestore: v.auto_restore,
    parts: { channels, roles, bans, server },
    limits,
    trustedIds,
  };
}

const parsePerson = (v: unknown): Person | null =>
  isObject(v) && typeof v.id === "string" && isTextOrNull(v.name) ? { id: v.id, name: v.name } : null;

const parseCandidate = (v: unknown) =>
  isObject(v) && typeof v.id === "string" && typeof v.name === "string" && isBoolean(v.bot) ? { id: v.id, name: v.name, bot: v.bot } : null;

const parseLog = (v: unknown): LogEntry | null =>
  isObject(v) && isDate(v.at) && typeof v.code === "string" && isObject(v.data) ? { at: v.at, code: v.code, data: v.data } : null;

function parseIncident(v: unknown): Incident | null {
  if (
    !isObject(v) ||
    typeof v.id !== "string" ||
    typeof v.trigger !== "string" ||
    !isDate(v.opened_at) ||
    !isDate(v.stopped_at) ||
    !(STATES as readonly unknown[]).includes(v.state) ||
    !isCount(v.actors) ||
    !isObject(v.counts) ||
    !Object.values(v.counts).every(isCount)
  ) {
    return null;
  }

  let actor: Incident["actor"] = null;
  if (v.actor !== null) {
    if (!isObject(v.actor) || !isTextOrNull(v.actor.name) || !isBoolean(v.actor.bot) || typeof v.actor.outcome !== "string") return null;
    actor = { name: v.actor.name, bot: v.actor.bot, outcome: v.actor.outcome };
  }

  const log = every(v.log, parseLog);
  if (!log) return null;

  return {
    id: v.id,
    trigger: v.trigger,
    openedAt: v.opened_at,
    stoppedAt: v.stopped_at,
    state: v.state as IncidentState,
    actor,
    actors: v.actors,
    counts: v.counts as Record<string, number>,
    log,
  };
}

/** Validates the JSON returned by `panel_anti_nuke`; anything off-shape is refused (null), never guessed at. */
export function parseAntiNuke(value: unknown): AntiNuke | null {
  if (!isObject(value)) return null;
  const v = value;
  const trusted = every(v.trusted, parsePerson);
  const candidates = every(v.candidates, parseCandidate);
  const incidents = every(v.incidents, parseIncident);
  const missing = every(v.missing_permissions, (entry) => (typeof entry === "string" ? entry : null));
  const settings = trusted
    ? parseSettings(
        v.settings,
        trusted.map((person) => person.id),
      )
    : null;

  if (
    !settings ||
    !trusted ||
    !candidates ||
    !incidents ||
    !missing ||
    !isDate(v.generated_at) ||
    !isBoolean(v.is_owner) ||
    !isCount(v.stopped_30d) ||
    !isCount(v.restored_30d) ||
    !isBoolean(v.restoring)
  ) {
    return null;
  }

  let snapshot: AntiNuke["snapshot"] = null;
  if (v.snapshot !== null) {
    if (!isObject(v.snapshot) || !isDate(v.snapshot.taken_at) || !isCount(v.snapshot.channels) || !isCount(v.snapshot.roles)) return null;
    snapshot = { takenAt: v.snapshot.taken_at, channels: v.snapshot.channels, roles: v.snapshot.roles };
  }

  let pending: AntiNuke["pending"] = null;
  if (v.pending !== null) {
    if (!isObject(v.pending) || !isRequest(v.pending.action) || !isDate(v.pending.requested_at)) return null;
    pending = { action: v.pending.action, requestedAt: v.pending.requested_at };
  }

  let lastFailure: AntiNuke["lastFailure"] = null;
  if (v.last_failure !== null) {
    if (!isObject(v.last_failure) || !isRequest(v.last_failure.action) || !isTextOrNull(v.last_failure.error) || !isDate(v.last_failure.at))
      return null;
    lastFailure = { action: v.last_failure.action, error: v.last_failure.error, at: v.last_failure.at };
  }

  return {
    generatedAt: v.generated_at,
    isOwner: v.is_owner,
    settings,
    missingPermissions: missing,
    trusted,
    candidates,
    snapshot,
    stopped30d: v.stopped_30d,
    restored30d: v.restored_30d,
    restoring: v.restoring,
    pending,
    lastFailure,
    incidents,
  };
}

/** Refuses a change the database would refuse: unknown keys, wrong types, values out of bounds. */
export function validPatch(patch: unknown): patch is SettingsPatch {
  if (!isObject(patch) || Object.keys(patch).length === 0) return false;

  return Object.entries(patch).every(([key, value]) => {
    switch (key) {
      case "enabled":
      case "autoRestore":
        return isBoolean(value);
      case "response":
        return isResponse(value);
      case "parts":
        return isObject(value) && PART_KEYS.every((part) => isBoolean(value[part]));
      case "limits":
        return isObject(value) && LIMIT_KEYS.every((limit) => isLimit(value[limit]));
      case "trustedIds":
        return Array.isArray(value) && value.length <= MAX_TRUSTED && value.every(isMemberId);
      default:
        return false;
    }
  });
}

/** The keys `panel_set_anti_nuke` expects. */
export function toArguments(patch: SettingsPatch): Record<string, boolean | number | string | string[]> {
  const args: Record<string, boolean | number | string | string[]> = {};
  if (patch.enabled !== undefined) args.enabled = patch.enabled;
  if (patch.response !== undefined) args.response = patch.response;
  if (patch.autoRestore !== undefined) args.auto_restore = patch.autoRestore;
  if (patch.parts) for (const part of PART_KEYS) args[`restore_${part}`] = patch.parts[part];
  if (patch.limits) for (const limit of LIMIT_KEYS) args[`limit_${limit}`] = patch.limits[limit];
  if (patch.trustedIds) args.trusted_ids = [...patch.trustedIds];
  return args;
}

/** What differs from the saved settings; null when nothing does. */
export function changes(saved: AntiNukeSettings, next: AntiNukeSettings): SettingsPatch | null {
  const patch = Object.fromEntries(
    (Object.keys(next) as (keyof AntiNukeSettings)[])
      .filter((key) => JSON.stringify(saved[key]) !== JSON.stringify(next[key]))
      .map((key) => [key, next[key]]),
  ) as SettingsPatch;

  return Object.keys(patch).length > 0 ? patch : null;
}

export const parseRequest = (value: unknown): "pending" | null => (isObject(value) && value.status === "pending" ? "pending" : null);
