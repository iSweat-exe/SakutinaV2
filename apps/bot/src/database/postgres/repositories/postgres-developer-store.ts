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
        .values(
          entries.map((entry) => ({
            discordId: entry.discordId,
            source: entry.source,
            displayName: entry.profile?.displayName ?? null,
            avatarUrl: entry.profile?.avatarUrl ?? null,
            syncedAt: at,
          })),
        )
        .onConflictDoUpdate({
          target: botDeveloper.discordId,
          set: {
            source: sql`excluded.source`,
            // A lookup that failed (null) keeps the name and picture stored by an earlier synchronisation.
            displayName: sql`coalesce(excluded.display_name, ${botDeveloper.displayName})`,
            avatarUrl: sql`coalesce(excluded.avatar_url, ${botDeveloper.avatarUrl})`,
            syncedAt: sql`excluded.synced_at`,
          },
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
