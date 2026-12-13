import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0058_shard_health.sql` (les migrations font foi). */
export const botShard = pgTable("bot_shard", {
  shardId: integer("shard_id").primaryKey(),
  status: text("status").notNull(),
  pingMs: integer("ping_ms"),
  guilds: integer("guilds").notNull().default(0),
  members: integer("members").notNull().default(0),
  disconnects: integer("disconnects").notNull().default(0),
  readyAt: timestamp("ready_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
