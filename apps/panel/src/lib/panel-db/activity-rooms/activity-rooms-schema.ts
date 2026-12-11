export type ActivityRoom = Readonly<{
  channelId: string;
  /** `null` while the room is still voting. */
  game: string | null;
  phase: "voting" | "launching" | "open";
  members: number;
  players: number;
  spectators: number;
  openedAt: string;
}>;

/** Shape of the JSON returned by `panel_activity_rooms`: the Activity rooms open right now (a snapshot refreshed by the bot). */
export type ActivityRooms = Readonly<{
  generatedAt: string;
  rooms: readonly ActivityRoom[];
}>;

const PHASES: ReadonlySet<string> = new Set(["voting", "launching", "open"]);

function count(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function parseRoom(value: unknown): ActivityRoom | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;
  const members = count(v.members);
  const players = count(v.players);
  const spectators = count(v.spectators);

  if (
    typeof v.channel_id !== "string" ||
    (v.game !== null && typeof v.game !== "string") ||
    typeof v.phase !== "string" ||
    !PHASES.has(v.phase) ||
    members === null ||
    players === null ||
    spectators === null ||
    typeof v.opened_at !== "string"
  ) {
    return null;
  }

  return {
    channelId: v.channel_id,
    game: v.game,
    phase: v.phase as ActivityRoom["phase"],
    members,
    players,
    spectators,
    openedAt: v.opened_at,
  };
}

/** Refuses (null) anything that does not have the expected shape. */
export function parseActivityRooms(value: unknown): ActivityRooms | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;

  if (typeof v.generated_at !== "string" || !Array.isArray(v.rooms)) {
    return null;
  }

  const rooms = v.rooms.map(parseRoom);

  if (rooms.some((room) => room === null)) {
    return null;
  }

  return { generatedAt: v.generated_at, rooms: rooms as ActivityRoom[] };
}
