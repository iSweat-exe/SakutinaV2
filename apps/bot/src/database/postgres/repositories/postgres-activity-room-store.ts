import { sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { activityRoom } from "@/database/postgres/schema/index.ts";
import type { ActivityRoomRow, ActivityRoomStore } from "@/domain/casino/activity-room-store.ts";

/** Instantané des salons de l'Activity, lu par `panel_activity_rooms`. */
export class PostgresActivityRoomStore implements ActivityRoomStore {
  constructor(private readonly db: Database) {}

  async publish(rooms: readonly ActivityRoomRow[], at: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const room of rooms) {
        const values = {
          guildId: room.guildId,
          channelId: room.channelId,
          game: room.game,
          phase: room.phase,
          members: room.members,
          players: room.players,
          spectators: room.spectators,
          openedAt: room.openedAt,
          updatedAt: at,
        };

        await tx
          .insert(activityRoom)
          .values(values)
          .onConflictDoUpdate({
            target: [activityRoom.guildId, activityRoom.channelId],
            // `opened_at` is kept: it is when the room first appeared, not when it was last published.
            set: {
              game: values.game,
              phase: values.phase,
              members: values.members,
              players: values.players,
              spectators: values.spectators,
              updatedAt: at,
            },
          });
      }

      const keys = rooms.map((room) => sql`(${room.guildId}, ${room.channelId})`);

      await tx
        .delete(activityRoom)
        .where(
          keys.length === 0 ? undefined : sql`(${activityRoom.guildId}, ${activityRoom.channelId}) NOT IN (${sql.join(keys, sql`, `)})`,
        );
    });
  }
}
