/** One open Activity room, as the panel shows it. Counters only: no member, no message. */
export type ActivityRoomRow = Readonly<{
  guildId: string;
  channelId: string;
  game: string | null;
  phase: string;
  members: number;
  players: number;
  spectators: number;
  openedAt: Date;
}>;

/** Where the bot publishes which Activity rooms are open (their state lives in memory; the panel only reads this snapshot). */
export interface ActivityRoomStore {
  /** Replaces the whole snapshot: rooms that are no longer listed disappear. */
  publish(rooms: readonly ActivityRoomRow[], at: Date): Promise<void>;
}
