import type { PGlite } from "@electric-sql/pglite";

import { CHANGELOG } from "../../../apps/bot/src/domain/changelog/entries.ts";

/** Release notes, as the bot copies them into the database at startup. */
export async function seedChangelog(client: PGlite): Promise<void> {
  for (const [sort, entry] of CHANGELOG.slice(0, 12).entries()) {
    await client.query("INSERT INTO changelog_entry (version, released_on, title, items, sort) VALUES ($1, $2, $3, $4, $5)", [
      entry.version,
      entry.date,
      entry.title,
      JSON.stringify(entry.items),
      sort,
    ]);
  }
}
