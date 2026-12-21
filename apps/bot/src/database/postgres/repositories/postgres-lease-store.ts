import { and, eq, or, sql } from "drizzle-orm";

import type { LeaseStore } from "@/domain/instance/lease-store.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { botInstanceLease } from "@/database/postgres/schema/index.ts";

export class PostgresLeaseStore implements LeaseStore {
  constructor(private readonly db: Database) {}

  async acquire(name: string, holder: string, ttlMs: number): Promise<boolean> {
    // The database clock decides expiry: the two instances may not agree on the time.
    const expiresAt = sql`now() + make_interval(secs => ${ttlMs / 1000})`;
    const taken = await this.db
      .insert(botInstanceLease)
      .values({ name, holder, expiresAt })
      .onConflictDoUpdate({
        target: botInstanceLease.name,
        set: { holder, expiresAt },
        setWhere: or(eq(botInstanceLease.holder, holder), sql`${botInstanceLease.expiresAt} < now()`),
      })
      .returning({ name: botInstanceLease.name });

    return taken.length > 0;
  }

  async release(name: string, holder: string): Promise<void> {
    await this.db.delete(botInstanceLease).where(and(eq(botInstanceLease.name, name), eq(botInstanceLease.holder, holder)));
  }
}
