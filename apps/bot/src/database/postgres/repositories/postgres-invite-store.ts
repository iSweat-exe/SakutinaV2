import { and, desc, eq, isNotNull, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { inviteJoin } from "@/database/postgres/schema/index.ts";
import type { InviteStore, InviterStats } from "@/domain/invites/invite-store.ts";

const joinedCount = sql<number>`count(*)::int`;
const leftCount = sql<number>`(count(*) filter (where ${inviteJoin.leftAt} is not null))::int`;

export class PostgresInviteStore implements InviteStore {
  constructor(private readonly db: Database) {}

  async recordJoin(guildId: string, memberId: string, inviterId: string | null, code: string | null, at: Date): Promise<void> {
    const values = { inviterId, code, joinedAt: at, leftAt: null };

    await this.db
      .insert(inviteJoin)
      .values({ guildId, memberId, ...values })
      .onConflictDoUpdate({ target: [inviteJoin.guildId, inviteJoin.memberId], set: values });
  }

  async recordLeave(guildId: string, memberId: string, at: Date): Promise<void> {
    await this.db
      .update(inviteJoin)
      .set({ leftAt: at })
      .where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.memberId, memberId)));
  }

  async statsOf(guildId: string, inviterId: string): Promise<InviterStats> {
    const [row] = await this.db
      .select({ joined: joinedCount, left: leftCount })
      .from(inviteJoin)
      .where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.inviterId, inviterId)));

    return { inviterId, joined: row?.joined ?? 0, left: row?.left ?? 0 };
  }

  async inviterOf(guildId: string, memberId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ inviterId: inviteJoin.inviterId })
      .from(inviteJoin)
      .where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.memberId, memberId)));

    return row?.inviterId ?? null;
  }

  async invitedBy(guildId: string, inviterId: string, limit: number) {
    const rows = await this.db
      .select({ memberId: inviteJoin.memberId, joinedAt: inviteJoin.joinedAt, leftAt: inviteJoin.leftAt })
      .from(inviteJoin)
      .where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.inviterId, inviterId)))
      .orderBy(desc(inviteJoin.joinedAt))
      .limit(limit);

    return rows.map((row) => ({ memberId: row.memberId, joinedAt: row.joinedAt, present: row.leftAt === null }));
  }

  async top(guildId: string, limit: number): Promise<readonly InviterStats[]> {
    const rows = await this.db
      .select({ inviterId: inviteJoin.inviterId, joined: joinedCount, left: leftCount })
      .from(inviteJoin)
      .where(and(eq(inviteJoin.guildId, guildId), isNotNull(inviteJoin.inviterId)))
      .groupBy(inviteJoin.inviterId)
      .orderBy(desc(sql`count(*) - count(*) filter (where ${inviteJoin.leftAt} is not null)`), desc(joinedCount), inviteJoin.inviterId)
      .limit(limit);

    return rows.flatMap((row) => (row.inviterId ? [{ inviterId: row.inviterId, joined: row.joined, left: row.left }] : []));
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(inviteJoin).where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.memberId, memberId)));
    await this.db
      .update(inviteJoin)
      .set({ inviterId: null })
      .where(and(eq(inviteJoin.guildId, guildId), eq(inviteJoin.inviterId, memberId)));
  }
}
