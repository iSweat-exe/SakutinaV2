import { index, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** Doit rester identique à `migrations/0049_invites_and_more.sql` (les migrations font foi). */
export const inviteJoin = pgTable(
  "invite_join",
  {
    guildId: text("guild_id").notNull(),
    memberId: text("member_id").notNull(),
    inviterId: text("inviter_id"),
    code: text("code"),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.guildId, table.memberId] }), index("invite_join_inviter").on(table.guildId, table.inviterId)],
);
