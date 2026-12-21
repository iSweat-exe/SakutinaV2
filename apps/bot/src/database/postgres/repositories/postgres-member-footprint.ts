import { sql, type SQL } from "drizzle-orm";

import type { MemberFootprint } from "@/domain/members/member-footprint.ts";
import type { Database } from "@/database/postgres/connection.ts";

/** Columns that designate a member in a table also keyed by `guild_id`. */
const MEMBER_COLUMNS = ["member_id", "user_id", "author_id", "target_id", "actor_id", "inviter_id", "opener_id", "host_id"];

export class PostgresMemberFootprint implements MemberFootprint {
  constructor(private readonly db: Database) {}

  async guildsOf(memberId: string): Promise<readonly string[]> {
    // Read from the catalog so that a table added by a later migration is covered without touching this file.
    const columns = rowsOf<{ table_name: string; column_name: string }>(
      await this.db.execute(sql`
        SELECT c.table_name, c.column_name FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.column_name IN (${sql.join(
            MEMBER_COLUMNS.map((name) => sql`${name}`),
            sql`, `,
          )})
          AND EXISTS (
            SELECT 1 FROM information_schema.columns g
            WHERE g.table_schema = c.table_schema AND g.table_name = c.table_name AND g.column_name = 'guild_id'
          )
      `),
    );

    if (columns.length === 0) {
      return [];
    }

    const selects: SQL[] = columns.map(
      (column) => sql`SELECT guild_id FROM ${sql.identifier(column.table_name)} WHERE ${sql.identifier(column.column_name)} = ${memberId}`,
    );
    const found = rowsOf<{ guild_id: string }>(await this.db.execute(sql.join(selects, sql` UNION `)));

    return found.map((row) => row.guild_id);
  }
}

/** postgres-js returns an array of rows, PGlite an object `{ rows }`. */
function rowsOf<Row>(result: unknown): readonly Row[] {
  return (Array.isArray(result) ? result : (result as { rows: unknown[] }).rows) as Row[];
}
