import { and, eq, isNotNull, ne, notInArray } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { changelogEntry, changelogPosted, changelogSettings } from "@/database/postgres/schema/index.ts";
import type { ChangelogStore } from "@/domain/changelog/changelog-store.ts";
import type { ChangelogEntry } from "@/domain/changelog/entries.ts";

/** Journal des nouveautés sur PostgreSQL. Les réglages sont écrits par le panneau (`panel_set_changelog`). */
export class PostgresChangelogStore implements ChangelogStore {
  constructor(private readonly db: Database) {}

  async enabledGuilds(): Promise<ReadonlyArray<Readonly<{ guildId: string; channelId: string }>>> {
    const rows = await this.db
      .select({ guildId: changelogSettings.guildId, channelId: changelogSettings.channelId })
      .from(changelogSettings)
      .where(eq(changelogSettings.enabled, true));

    return rows.flatMap((row) => (row.channelId ? [{ guildId: row.guildId, channelId: row.channelId }] : []));
  }

  async posted(guildId: string): Promise<ReadonlySet<string>> {
    const rows = await this.db
      .select({ version: changelogPosted.version })
      .from(changelogPosted)
      .where(eq(changelogPosted.guildId, guildId));

    return new Set(rows.map((row) => row.version));
  }

  async claim(guildId: string, version: string, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(changelogPosted)
      .values({ guildId, version, postedAt: at })
      .onConflictDoNothing()
      .returning({ version: changelogPosted.version });

    return rows.length > 0;
  }

  async release(guildId: string, version: string): Promise<void> {
    await this.db.delete(changelogPosted).where(and(eq(changelogPosted.guildId, guildId), eq(changelogPosted.version, version)));
  }

  async rememberMessage(guildId: string, version: string, channelId: string, messageId: string): Promise<void> {
    await this.db
      .update(changelogPosted)
      .set({ channelId, messageId })
      .where(and(eq(changelogPosted.guildId, guildId), eq(changelogPosted.version, version)));
  }

  async staleMessages(
    guildId: string,
    keepVersion: string,
  ): Promise<ReadonlyArray<Readonly<{ version: string; channelId: string; messageId: string }>>> {
    const rows = await this.db
      .select({ version: changelogPosted.version, channelId: changelogPosted.channelId, messageId: changelogPosted.messageId })
      .from(changelogPosted)
      .where(and(eq(changelogPosted.guildId, guildId), ne(changelogPosted.version, keepVersion), isNotNull(changelogPosted.messageId)));

    return rows.flatMap((row) =>
      row.channelId && row.messageId ? [{ version: row.version, channelId: row.channelId, messageId: row.messageId }] : [],
    );
  }

  async forgetMessage(guildId: string, version: string): Promise<void> {
    await this.db
      .update(changelogPosted)
      .set({ channelId: null, messageId: null })
      .where(and(eq(changelogPosted.guildId, guildId), eq(changelogPosted.version, version)));
  }

  async syncEntries(entries: readonly ChangelogEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [index, entry] of entries.entries()) {
        const values = { version: entry.version, releasedOn: entry.date, title: entry.title, items: [...entry.items], sort: index };

        await tx.insert(changelogEntry).values(values).onConflictDoUpdate({ target: changelogEntry.version, set: values });
      }

      await tx.delete(changelogEntry).where(
        notInArray(
          changelogEntry.version,
          entries.map((entry) => entry.version),
        ),
      );
    });
  }
}
