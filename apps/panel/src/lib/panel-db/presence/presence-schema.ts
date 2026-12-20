/** Shape returned by `panel_presence`, and its validation (no I/O). */
export const PRESENCE_STATUSES = ["online", "idle", "dnd", "offline"] as const;
export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export type PresenceSeconds = Readonly<Record<PresenceStatus, number>>;
export type PresenceDay = PresenceSeconds & Readonly<{ day: string }>;
export type PresenceGame = Readonly<{ name: string; kind: string; seconds: number; players: number; applicationId: string | null }>;

export type Presence = Readonly<{
  generatedAt: string;
  days: number;
  /** Members seen in the period. */
  members: number;
  totals: PresenceSeconds;
  daily: readonly PresenceDay[];
  games: readonly PresenceGame[];
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function parseSeconds(value: unknown): PresenceSeconds | null {
  return isObject(value) && PRESENCE_STATUSES.every((status) => isCount(value[status]))
    ? { online: value.online as number, idle: value.idle as number, dnd: value.dnd as number, offline: value.offline as number }
    : null;
}

export function parsePresence(value: unknown): Presence | null {
  if (!isObject(value) || typeof value.generated_at !== "string" || !isCount(value.days) || !isCount(value.members)) {
    return null;
  }

  const totals = parseSeconds(value.totals);

  if (!totals || !Array.isArray(value.daily) || !Array.isArray(value.games)) {
    return null;
  }

  const daily: PresenceDay[] = [];

  for (const entry of value.daily) {
    const seconds = parseSeconds(entry);

    if (!seconds || !isObject(entry) || typeof entry.day !== "string") {
      return null;
    }

    daily.push({ ...seconds, day: entry.day });
  }

  const games: PresenceGame[] = [];

  for (const entry of value.games) {
    if (
      !isObject(entry) ||
      typeof entry.name !== "string" ||
      typeof entry.kind !== "string" ||
      !isCount(entry.seconds) ||
      !isCount(entry.players)
    ) {
      return null;
    }

    if (entry.application_id !== null && entry.application_id !== undefined && typeof entry.application_id !== "string") {
      return null;
    }

    games.push({
      name: entry.name,
      kind: entry.kind,
      seconds: entry.seconds,
      players: entry.players,
      applicationId: entry.application_id ?? null,
    });
  }

  return { generatedAt: value.generated_at, days: value.days, members: value.members, totals, daily, games };
}
