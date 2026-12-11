import { integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0045_activity_room.sql` (les migrations font foi). */
export const activityRoom = pgTable(
  "activity_room",
  {
    guildId: text("guild_id").notNull(),
    channelId: text("channel_id").notNull(),
    game: text("game"),
    phase: text("phase").notNull(),
    members: integer("members").notNull().default(0),
    players: integer("players").notNull().default(0),
    spectators: integer("spectators").notNull().default(0),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.channelId] })],
);
