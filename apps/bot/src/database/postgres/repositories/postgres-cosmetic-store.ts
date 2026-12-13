import { and, eq } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { activityCosmetic } from "@/database/postgres/schema/index.ts";
import type { CosmeticStore } from "@/domain/casino/cosmetic-store.ts";

export class PostgresCosmeticStore implements CosmeticStore {
  constructor(private readonly db: Database) {}

  async owned(guildId: string, memberId: string): Promise<readonly string[]> {
    const rows = await this.db
      .select({ item: activityCosmetic.item })
      .from(activityCosmetic)
      .where(and(eq(activityCosmetic.guildId, guildId), eq(activityCosmetic.memberId, memberId)));

    return rows.map((row) => row.item);
  }

  async add(guildId: string, memberId: string, item: string, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(activityCosmetic)
      .values({ guildId, memberId, item, createdAt: at })
      .onConflictDoNothing()
      .returning({ item: activityCosmetic.item });

    return rows.length > 0;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(activityCosmetic).where(and(eq(activityCosmetic.guildId, guildId), eq(activityCosmetic.memberId, memberId)));
  }
}
