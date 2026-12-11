import { eq } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { eventPost } from "@/database/postgres/schema/index.ts";
import type { EventPost, EventPostStore } from "@/domain/community/event-post-store.ts";

/** Messages d'événements en cours sur PostgreSQL : une ligne par serveur. */
export class PostgresEventPostStore implements EventPostStore {
  constructor(private readonly db: Database) {}

  async save(post: EventPost): Promise<void> {
    const values = { guildId: post.guildId, channelId: post.channelId, messageId: post.messageId };

    await this.db
      .insert(eventPost)
      .values(values)
      .onConflictDoUpdate({
        target: eventPost.guildId,
        set: { channelId: post.channelId, messageId: post.messageId, createdAt: new Date() },
      });
  }

  async remove(guildId: string): Promise<void> {
    await this.db.delete(eventPost).where(eq(eventPost.guildId, guildId));
  }

  async all(): Promise<readonly EventPost[]> {
    return this.db.select({ guildId: eventPost.guildId, channelId: eventPost.channelId, messageId: eventPost.messageId }).from(eventPost);
  }
}
