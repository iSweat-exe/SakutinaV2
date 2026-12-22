import { and, asc, eq, isNotNull, lt, lte, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { roleGrant, roleJob } from "@/database/postgres/schema/index.ts";
import type { RoleGrantStore, RoleJobProgress, RoleJobStore } from "@/domain/roles/role-store.ts";
import type { RoleGrant, RoleJob, RoleJobFailure, RoleJobStatus } from "@/domain/roles/role-types.ts";

const ofGrant = (guildId: string, memberId: string, roleId: string) =>
  and(eq(roleGrant.guildId, guildId), eq(roleGrant.memberId, memberId), eq(roleGrant.roleId, roleId));

export class PostgresRoleGrantStore implements RoleGrantStore {
  constructor(private readonly db: Database) {}

  async get(guildId: string, memberId: string, roleId: string): Promise<RoleGrant | null> {
    const [row] = await this.db
      .select()
      .from(roleGrant)
      .where(ofGrant(guildId, memberId, roleId));

    return row ?? null;
  }

  async ofMember(guildId: string, memberId: string): Promise<readonly RoleGrant[]> {
    return this.db
      .select()
      .from(roleGrant)
      .where(and(eq(roleGrant.guildId, guildId), eq(roleGrant.memberId, memberId)))
      .orderBy(asc(roleGrant.expiresAt));
  }

  async save(grant: RoleGrant): Promise<void> {
    await this.db
      .insert(roleGrant)
      .values(grant)
      .onConflictDoUpdate({
        target: [roleGrant.guildId, roleGrant.memberId, roleGrant.roleId],
        set: {
          source: grant.source,
          expiresAt: grant.expiresAt,
          nextAttemptAt: grant.nextAttemptAt,
          attempts: grant.attempts,
        },
      });
  }

  async remove(guildId: string, memberId: string, roleId: string): Promise<void> {
    await this.db.delete(roleGrant).where(ofGrant(guildId, memberId, roleId));
  }

  async removeMember(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(roleGrant).where(and(eq(roleGrant.guildId, guildId), eq(roleGrant.memberId, memberId)));
  }

  async removeRole(guildId: string, roleId: string): Promise<void> {
    await this.db.delete(roleGrant).where(and(eq(roleGrant.guildId, guildId), eq(roleGrant.roleId, roleId)));
  }

  async due(at: Date, limit: number): Promise<readonly RoleGrant[]> {
    return this.db.select().from(roleGrant).where(lte(roleGrant.nextAttemptAt, at)).orderBy(asc(roleGrant.nextAttemptAt)).limit(limit);
  }

  async pending(guildId: string, limit: number): Promise<Readonly<{ total: number; grants: readonly RoleGrant[] }>> {
    const [count] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(roleGrant)
      .where(eq(roleGrant.guildId, guildId));
    const grants = await this.db
      .select()
      .from(roleGrant)
      .where(eq(roleGrant.guildId, guildId))
      .orderBy(asc(roleGrant.expiresAt))
      .limit(limit);

    return { total: count?.total ?? 0, grants };
  }
}

const toJob = ({ cursorMemberId, ...row }: typeof roleJob.$inferSelect): RoleJob => ({ ...row, cursor: cursorMemberId });

export class PostgresRoleJobStore implements RoleJobStore {
  constructor(private readonly db: Database) {}

  async start({ cursor, ...job }: RoleJob): Promise<boolean> {
    // The unique index on running operations settles two confirmations arriving together.
    const rows = await this.db
      .insert(roleJob)
      .values({ ...job, cursorMemberId: cursor })
      .onConflictDoNothing()
      .returning({ id: roleJob.id });

    return rows.length > 0;
  }

  async get(id: string): Promise<RoleJob | null> {
    const [row] = await this.db.select().from(roleJob).where(eq(roleJob.id, id));

    return row ? toJob(row) : null;
  }

  async running(guildId: string): Promise<RoleJob | null> {
    const [row] = await this.db
      .select()
      .from(roleJob)
      .where(and(eq(roleJob.guildId, guildId), eq(roleJob.status, "running")));

    return row ? toJob(row) : null;
  }

  async runnable(limit: number): Promise<readonly RoleJob[]> {
    const rows = await this.db.select().from(roleJob).where(eq(roleJob.status, "running")).orderBy(asc(roleJob.updatedAt)).limit(limit);

    return rows.map(toJob);
  }

  async progress(id: string, { cursor, ...progress }: RoleJobProgress): Promise<void> {
    await this.db
      .update(roleJob)
      .set({ ...progress, cursorMemberId: cursor })
      .where(eq(roleJob.id, id));
  }

  async finish(id: string, status: Exclude<RoleJobStatus, "running">, failure: RoleJobFailure | null, at: Date): Promise<RoleJob | null> {
    const [row] = await this.db
      .update(roleJob)
      .set({ status, failure, cursorMemberId: null, updatedAt: at, finishedAt: at })
      .where(and(eq(roleJob.id, id), eq(roleJob.status, "running")))
      .returning();

    return row ? toJob(row) : null;
  }

  async setMessage(id: string, messageId: string): Promise<void> {
    await this.db.update(roleJob).set({ messageId }).where(eq(roleJob.id, id));
  }

  async purge(before: Date): Promise<number> {
    const rows = await this.db
      .delete(roleJob)
      .where(and(isNotNull(roleJob.finishedAt), lt(roleJob.finishedAt, before)))
      .returning({ id: roleJob.id });

    return rows.length;
  }
}
