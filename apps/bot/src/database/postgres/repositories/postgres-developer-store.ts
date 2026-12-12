import { notInArray, sql } from "drizzle-orm";

import type { DeveloperEntry, DeveloperStore } from "@/domain/developers/developer-store.ts";
import type { Database } from "../connection.ts";
import { botDeveloper } from "../schema/index.ts";

/** Développeurs du bot sur PostgreSQL : lus par `panel_assert_developer` pour ouvrir la page /dev du panneau. */
export class PostgresDeveloperStore implements DeveloperStore {
  constructor(private readonly db: Database) {}

  async replace(entries: readonly DeveloperEntry[], at: Date): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (entries.length === 0) {
        await tx.delete(botDeveloper);

        return;
      }

      await tx
        .insert(botDeveloper)
        .values(entries.map((entry) => ({ discordId: entry.discordId, source: entry.source, syncedAt: at })))
        .onConflictDoUpdate({
          target: botDeveloper.discordId,
          set: { source: sql`excluded.source`, syncedAt: sql`excluded.synced_at` },
        });
      await tx.delete(botDeveloper).where(
        notInArray(
          botDeveloper.discordId,
          entries.map((entry) => entry.discordId),
        ),
      );
    });
  }
}
