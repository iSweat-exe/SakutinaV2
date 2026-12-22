import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";

import type {
  ExpiredBan,
  NewSanction,
  NewScheduledSanction,
  PanelGrant,
  Sanction,
  SanctionCommand,
  SanctionKind,
  SanctionStore,
  ScheduledSanction,
  ScheduledStatus,
} from "@/domain/moderation/sanction-store.ts";
import type { Database } from "../connection.ts";
import { moderationCommand, moderationSanction, moderationScheduled, panelAdmin, panelAdminPermission } from "../schema/index.ts";

type Row = typeof moderationSanction.$inferSelect;

const toSanction = ({ liftAttempts: _attempts, liftAfter: _after, ...row }: Row): Sanction => ({ ...row, kind: row.kind as SanctionKind });

const toScheduled = ({
  nextAttemptAt: _next,
  processedAt: _processed,
  ...row
}: typeof moderationScheduled.$inferSelect): ScheduledSanction => ({
  ...row,
  kind: row.kind as SanctionKind,
  source: row.source as ScheduledSanction["source"],
  status: row.status as ScheduledStatus,
});

/** Waiting, including a reservation that is being applied. */
const OPEN_STATUSES = ["pending", "running"];

const activeAt = (now: Date) =>
  and(
    isNull(moderationSanction.revokedAt),
    or(eq(moderationSanction.kind, "ban"), isNull(moderationSanction.endsAt), gt(moderationSanction.endsAt, now)),
  );

export class PostgresSanctionStore implements SanctionStore {
  constructor(private readonly db: Database) {}

  async add(sanction: NewSanction): Promise<Sanction> {
    return this.db.transaction(async (tx) => {
      await tx
        .update(moderationSanction)
        .set({ revokedAt: sanction.createdAt, revokedBy: null })
        .where(
          and(
            eq(moderationSanction.guildId, sanction.guildId),
            eq(moderationSanction.memberId, sanction.memberId),
            eq(moderationSanction.kind, sanction.kind),
            activeAt(sanction.createdAt),
          ),
        );

      const [row] = await tx.insert(moderationSanction).values(sanction).returning();

      if (!row) {
        throw new Error("Sanction insert returned no row");
      }

      return toSanction(row);
    });
  }

  async close(guildId: string, memberId: string, kind: SanctionKind, at: Date, by: string | null): Promise<number> {
    const closed = await this.db
      .update(moderationSanction)
      .set({ revokedAt: at, revokedBy: by })
      .where(
        and(
          eq(moderationSanction.guildId, guildId),
          eq(moderationSanction.memberId, memberId),
          eq(moderationSanction.kind, kind),
          activeAt(at),
        ),
      )
      .returning({ id: moderationSanction.id });

    return closed.length;
  }

  async find(id: number): Promise<Sanction | null> {
    const [row] = await this.db.select().from(moderationSanction).where(eq(moderationSanction.id, id));

    return row ? toSanction(row) : null;
  }

  async hasActive(guildId: string, memberId: string, kind: SanctionKind, now: Date): Promise<boolean> {
    const [row] = await this.db
      .select({ id: moderationSanction.id })
      .from(moderationSanction)
      .where(
        and(
          eq(moderationSanction.guildId, guildId),
          eq(moderationSanction.memberId, memberId),
          eq(moderationSanction.kind, kind),
          activeAt(now),
        ),
      )
      .limit(1);

    return row !== undefined;
  }

  async discard(guildId: string, memberId: string, kind: SanctionKind, since: Date): Promise<number> {
    const removed = await this.db
      .delete(moderationSanction)
      .where(
        and(
          eq(moderationSanction.guildId, guildId),
          eq(moderationSanction.memberId, memberId),
          eq(moderationSanction.kind, kind),
          gte(moderationSanction.createdAt, since),
        ),
      )
      .returning({ id: moderationSanction.id });

    return removed.length;
  }

  async purgeClosedBefore(before: Date): Promise<number> {
    const removed = await this.db
      .delete(moderationSanction)
      .where(
        and(
          sql`coalesce(${moderationSanction.revokedAt}, ${moderationSanction.endsAt}) < ${before.toISOString()}::timestamptz`,
          // A temporary ban is only over once it has been lifted.
          or(sql`${moderationSanction.kind} <> 'ban'`, isNotNull(moderationSanction.revokedAt)),
          // Discord keeps the reason of the first ban when a temporary one is replaced: it is needed until the last one ends.
          sql`NOT (${moderationSanction.kind} = 'ban' AND ${moderationSanction.endsAt} IS NOT NULL AND EXISTS (
            SELECT 1 FROM moderation_sanction AS running
            WHERE running.guild_id = ${moderationSanction.guildId} AND running.member_id = ${moderationSanction.memberId}
              AND running.kind = 'ban' AND running.revoked_at IS NULL AND running.ends_at IS NOT NULL
          ))`,
        ),
      )
      .returning({ id: moderationSanction.id });

    await this.db.delete(moderationScheduled).where(lt(moderationScheduled.processedAt, before));

    // Les demandes traitées depuis longtemps n'ont plus d'intérêt non plus.
    await this.db
      .delete(moderationCommand)
      .where(and(sql`${moderationCommand.status} <> 'pending'`, lt(moderationCommand.processedAt, before)));

    return removed.length;
  }

  async enqueueCommand(guildId: string, sanctionId: number, requestedBy: string): Promise<void> {
    await this.db.insert(moderationCommand).values({ guildId, sanctionId, requestedBy });
  }

  async enqueueBan(guildId: string, memberId: string, reason: string, requestedBy: string): Promise<void> {
    await this.db.insert(moderationCommand).values({ guildId, action: "ban", memberId, reason, requestedBy });
  }

  async pendingCommands(limit: number): Promise<readonly SanctionCommand[]> {
    const rows = await this.db
      .select()
      .from(moderationCommand)
      .where(eq(moderationCommand.status, "pending"))
      .orderBy(asc(moderationCommand.requestedAt))
      .limit(limit);

    return rows.flatMap(({ id, guildId, action, sanctionId, memberId, reason, requestedBy }): SanctionCommand[] => {
      if (action === "ban" && memberId && reason) {
        return [{ id, guildId, action, memberId, reason, requestedBy }];
      }

      return action === "revoke" && sanctionId !== null ? [{ id, guildId, action, sanctionId, requestedBy }] : [];
    });
  }

  async finishCommand(id: string, status: "done" | "failed", at: Date, error?: string): Promise<void> {
    await this.db
      .update(moderationCommand)
      .set({ status, processedAt: at, error: error?.slice(0, 300) ?? null })
      .where(eq(moderationCommand.id, id));
  }

  async expiredBans(now: Date, limit: number): Promise<readonly ExpiredBan[]> {
    const rows = await this.db
      .select()
      .from(moderationSanction)
      .where(
        and(
          eq(moderationSanction.kind, "ban"),
          isNull(moderationSanction.revokedAt),
          isNotNull(moderationSanction.endsAt),
          lte(moderationSanction.endsAt, now),
          or(isNull(moderationSanction.liftAfter), lte(moderationSanction.liftAfter, now)),
        ),
      )
      .orderBy(asc(moderationSanction.endsAt))
      .limit(limit);

    return rows.flatMap(({ id, guildId, memberId, endsAt, reason, liftAttempts }) =>
      endsAt ? [{ id, guildId, memberId, endsAt, reason, attempts: liftAttempts }] : [],
    );
  }

  async postponeLift(id: number, attempts: number, after: Date): Promise<void> {
    await this.db.update(moderationSanction).set({ liftAttempts: attempts, liftAfter: after }).where(eq(moderationSanction.id, id));
  }

  async temporaryBanReasons(guildId: string, memberId: string): Promise<readonly string[]> {
    const rows = await this.db
      .select({ reason: moderationSanction.reason })
      .from(moderationSanction)
      .where(
        and(
          eq(moderationSanction.guildId, guildId),
          eq(moderationSanction.memberId, memberId),
          eq(moderationSanction.kind, "ban"),
          isNotNull(moderationSanction.endsAt),
        ),
      );

    return rows.map(({ reason }) => reason);
  }

  async adoptReissued(id: number, reason: string): Promise<void> {
    await this.db.update(moderationSanction).set({ endsAt: null, moderatorId: null, reason }).where(eq(moderationSanction.id, id));
  }

  async panelGrant(guildId: string, discordId: string): Promise<PanelGrant> {
    const [admin] = await this.db
      .select({ id: panelAdmin.discordId })
      .from(panelAdmin)
      .where(and(eq(panelAdmin.guildId, guildId), eq(panelAdmin.discordId, discordId)));
    const [restriction] = await this.db
      .select({ permissions: panelAdminPermission.permissions })
      .from(panelAdminPermission)
      .where(and(eq(panelAdminPermission.guildId, guildId), eq(panelAdminPermission.discordId, discordId)));

    return { manual: admin !== undefined, blocked: restriction !== undefined && !restriction.permissions.includes("moderation.manage") };
  }

  async cancelScheduledBy(guildId: string, requestedBy: string, at: Date): Promise<number> {
    const cancelled = await this.db
      .update(moderationScheduled)
      .set({ status: "cancelled", processedAt: at })
      .where(
        and(
          eq(moderationScheduled.guildId, guildId),
          eq(moderationScheduled.requestedBy, requestedBy),
          inArray(moderationScheduled.status, OPEN_STATUSES),
        ),
      )
      .returning({ id: moderationScheduled.id });

    return cancelled.length;
  }

  async schedule(sanction: NewScheduledSanction): Promise<ScheduledSanction> {
    const [row] = await this.db
      .insert(moderationScheduled)
      .values({ ...sanction, nextAttemptAt: sanction.startsAt })
      .returning();

    if (!row) {
      throw new Error("Scheduled sanction insert returned no row");
    }

    return toScheduled(row);
  }

  async scheduledOf(guildId: string, limit: number): Promise<readonly ScheduledSanction[]> {
    const rows = await this.db
      .select()
      .from(moderationScheduled)
      .where(and(eq(moderationScheduled.guildId, guildId), inArray(moderationScheduled.status, OPEN_STATUSES)))
      .orderBy(asc(moderationScheduled.startsAt), asc(moderationScheduled.id))
      .limit(limit);

    return rows.map(toScheduled);
  }

  async cancelScheduled(guildId: string, id: number, at: Date): Promise<ScheduledSanction | null> {
    const [row] = await this.db
      .update(moderationScheduled)
      .set({ status: "cancelled", processedAt: at })
      .where(and(eq(moderationScheduled.id, id), eq(moderationScheduled.guildId, guildId), eq(moderationScheduled.status, "pending")))
      .returning();

    return row ? toScheduled(row) : null;
  }

  async claimDue(now: Date, until: Date, limit: number): Promise<readonly ScheduledSanction[]> {
    const due = and(inArray(moderationScheduled.status, OPEN_STATUSES), lte(moderationScheduled.nextAttemptAt, now));
    const ids = await this.db
      .select({ id: moderationScheduled.id })
      .from(moderationScheduled)
      .where(due)
      .orderBy(asc(moderationScheduled.nextAttemptAt))
      .limit(limit);

    if (ids.length === 0) {
      return [];
    }

    const rows = await this.db
      .update(moderationScheduled)
      .set({ status: "running", attempts: sql`${moderationScheduled.attempts} + 1`, nextAttemptAt: until })
      // Checked again: a sanction cancelled since the select must stay cancelled.
      .where(
        and(
          inArray(
            moderationScheduled.id,
            ids.map((row) => row.id),
          ),
          due,
        ),
      )
      .returning();

    return rows.map(toScheduled);
  }

  async finishScheduled(id: number, status: "done" | "failed" | "skipped", at: Date, error?: string): Promise<void> {
    await this.db
      .update(moderationScheduled)
      .set({ status, processedAt: at, error: error?.slice(0, 300) ?? null })
      .where(eq(moderationScheduled.id, id));
  }

  async retryScheduled(id: number, after: Date, error: string): Promise<void> {
    await this.db
      .update(moderationScheduled)
      .set({ status: "pending", nextAttemptAt: after, error: error.slice(0, 300) })
      .where(and(eq(moderationScheduled.id, id), eq(moderationScheduled.status, "running")));
  }

  async forgetProcessed(guildId: string, memberId: string): Promise<void> {
    await this.db
      .delete(moderationScheduled)
      .where(
        and(
          eq(moderationScheduled.guildId, guildId),
          eq(moderationScheduled.memberId, memberId),
          sql`${moderationScheduled.status} NOT IN ('pending', 'running')`,
        ),
      );
  }
}
