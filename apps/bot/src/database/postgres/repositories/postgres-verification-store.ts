import { and, desc, eq, gt, gte, isNull, lt, ne, sql } from "drizzle-orm";

import {
  RISK_KINDS,
  type Gate,
  type NewGate,
  type RiskKind,
  type RiskReason,
  type RiskSignal,
  type VerificationLink,
  type VerificationRecord,
  type ClientInfo,
} from "@/domain/verification/verification-types.ts";
import type { NewRecord, VerificationStore } from "@/domain/verification/verification-store.ts";
import type { Database } from "../connection.ts";
import { riskSignal, verificationGate, verificationLink, verificationRecord } from "../schema/index.ts";

const toGate = (row: typeof verificationGate.$inferSelect): Gate => ({
  ...row,
  status: row.status === "pending" || row.status === "failed" ? row.status : "posted",
});

const toLink = (row: typeof verificationLink.$inferSelect): VerificationLink => ({
  tokenHash: row.tokenHash,
  gateId: row.gateId,
  guildId: row.guildId,
  userId: row.userId,
  expiresAt: row.expiresAt,
  usedAt: row.usedAt,
});

const toRecord = (row: typeof verificationRecord.$inferSelect): VerificationRecord => ({
  id: row.id,
  guildId: row.guildId,
  gateId: row.gateId ?? "",
  userId: row.userId,
  ipHash: row.ipHash,
  fingerprintHash: row.fingerprintHash,
  userAgent: row.userAgent,
  country: row.country,
  clientInfo: row.clientInfo as ClientInfo,
  proxy: row.proxy,
  riskScore: row.riskScore,
  riskReasons: Array.isArray(row.riskReasons) ? (row.riskReasons as RiskReason[]) : [],
  roleGiven: row.roleGiven,
  verifiedAt: row.verifiedAt,
});

/** `execute` answers with an array (postgres-js) or `{ rows }` (PGlite). */
const rowCount = (result: unknown): number =>
  Array.isArray(result) ? result.length : ((result as { rows?: unknown[] }).rows?.length ?? 0);

const isRiskKind = (value: string): value is RiskKind => (RISK_KINDS as readonly string[]).includes(value);

export class PostgresVerificationStore implements VerificationStore {
  constructor(private readonly db: Database) {}

  async createGate(gate: NewGate): Promise<Gate> {
    const [row] = await this.db.insert(verificationGate).values(gate).returning();

    if (!row) {
      throw new Error("Could not create the verification gate");
    }

    return toGate(row);
  }

  async gate(id: string): Promise<Gate | null> {
    const [row] = await this.db.select().from(verificationGate).where(eq(verificationGate.id, id)).limit(1);
    return row ? toGate(row) : null;
  }

  async gates(guildId: string): Promise<readonly Gate[]> {
    return (await this.db.select().from(verificationGate).where(eq(verificationGate.guildId, guildId)).limit(50)).map(toGate);
  }

  async setGateMessage(id: string, messageId: string): Promise<void> {
    await this.db.update(verificationGate).set({ messageId }).where(eq(verificationGate.id, id));
  }

  async gatesToPost(limit: number): Promise<readonly Gate[]> {
    return (
      await this.db
        .select()
        .from(verificationGate)
        .where(eq(verificationGate.status, "pending"))
        .orderBy(verificationGate.createdAt)
        .limit(limit)
    ).map(toGate);
  }

  async markGate(id: string, status: "posted" | "failed", messageId: string | null): Promise<void> {
    await this.db
      .update(verificationGate)
      .set(messageId ? { status, messageId } : { status })
      .where(eq(verificationGate.id, id));
  }

  async setGateEnabled(id: string, enabled: boolean): Promise<void> {
    await this.db.update(verificationGate).set({ enabled }).where(eq(verificationGate.id, id));
  }

  async issueLink(
    link: Pick<VerificationLink, "tokenHash" | "gateId" | "guildId" | "userId" | "expiresAt"> & Readonly<{ createdAt: Date }>,
    since: Date,
    limit: number,
  ): Promise<boolean> {
    // Comptage et insertion dans la même instruction : deux clics simultanés ne dépassent pas la limite.
    const inserted = await this.db.execute(sql`
      INSERT INTO verification_link (token_hash, gate_id, guild_id, user_id, expires_at, created_at)
      SELECT ${link.tokenHash}, ${link.gateId}::uuid, ${link.guildId}, ${link.userId}, ${link.expiresAt.toISOString()}::timestamptz, ${link.createdAt.toISOString()}::timestamptz
      WHERE (
        SELECT count(*) FROM verification_link
        WHERE guild_id = ${link.guildId} AND user_id = ${link.userId} AND created_at >= ${since.toISOString()}::timestamptz
      ) < ${limit}
      RETURNING token_hash
    `);

    return rowCount(inserted) > 0;
  }

  async link(tokenHash: string): Promise<VerificationLink | null> {
    const [row] = await this.db.select().from(verificationLink).where(eq(verificationLink.tokenHash, tokenHash)).limit(1);
    return row ? toLink(row) : null;
  }

  async consumeLink(tokenHash: string, at: Date): Promise<VerificationLink | null> {
    const [row] = await this.db
      .update(verificationLink)
      .set({ usedAt: at })
      .where(and(eq(verificationLink.tokenHash, tokenHash), isNull(verificationLink.usedAt), gt(verificationLink.expiresAt, at)))
      .returning();

    return row ? toLink(row) : null;
  }

  async addRecord(record: NewRecord, at: Date): Promise<string> {
    const [row] = await this.db
      .insert(verificationRecord)
      .values({
        guildId: record.guildId,
        gateId: record.gateId,
        userId: record.userId,
        ipHash: record.ipHash,
        fingerprintHash: record.fingerprintHash,
        userAgent: record.userAgent,
        country: record.country,
        clientInfo: record.clientInfo,
        proxy: record.proxy,
        riskScore: record.riskScore,
        riskReasons: [...record.riskReasons],
        verifiedAt: at,
      })
      .returning({ id: verificationRecord.id });

    if (!row) {
      throw new Error("Could not record the verification");
    }

    return row.id;
  }

  async markRoleGiven(recordId: string): Promise<void> {
    await this.db.update(verificationRecord).set({ roleGiven: true }).where(eq(verificationRecord.id, recordId));
  }

  async sharedIpAccounts(ipHash: string, userId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(distinct ${verificationRecord.userId})::int` })
      .from(verificationRecord)
      .where(and(eq(verificationRecord.ipHash, ipHash), ne(verificationRecord.userId, userId), gt(verificationRecord.verifiedAt, since)));

    return row?.count ?? 0;
  }

  async sharedFingerprintAccounts(fingerprintHash: string, userId: string, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(distinct ${verificationRecord.userId})::int` })
      .from(verificationRecord)
      .where(
        and(
          eq(verificationRecord.fingerprintHash, fingerprintHash),
          ne(verificationRecord.userId, userId),
          gt(verificationRecord.verifiedAt, since),
        ),
      );

    return row?.count ?? 0;
  }

  async recentRecords(guildId: string, limit: number): Promise<readonly VerificationRecord[]> {
    return (
      await this.db
        .select()
        .from(verificationRecord)
        .where(eq(verificationRecord.guildId, guildId))
        .orderBy(desc(verificationRecord.verifiedAt))
        .limit(limit)
    ).map(toRecord);
  }

  async signalsFor(userId: string, ipHash: string, limit: number): Promise<readonly Readonly<{ signal: RiskSignal; viaIp: boolean }>[]> {
    const rows = await this.db
      .select({
        guildId: riskSignal.guildId,
        userId: riskSignal.userId,
        kind: riskSignal.kind,
        occurredAt: riskSignal.occurredAt,
      })
      .from(riskSignal)
      .where(
        and(
          isNull(riskSignal.revokedAt),
          sql`(${riskSignal.userId} = ${userId} OR ${riskSignal.userId} IN (
            SELECT user_id FROM verification_record WHERE ip_hash = ${ipHash}
          ))`,
        ),
      )
      .orderBy(desc(riskSignal.occurredAt))
      .limit(limit);

    return rows
      .filter((row): row is typeof row & { kind: RiskKind } => isRiskKind(row.kind))
      .map((row) => ({
        signal: { guildId: row.guildId, userId: row.userId, kind: row.kind, occurredAt: row.occurredAt },
        viaIp: row.userId !== userId,
      }));
  }

  async addSignal(guildId: string, userId: string, kind: RiskKind, at: Date): Promise<boolean> {
    const rows = await this.db
      .insert(riskSignal)
      .values({ guildId, userId, kind, occurredAt: at })
      .onConflictDoNothing()
      .returning({ id: riskSignal.id });
    return rows.length > 0;
  }

  async removeSignal(guildId: string, userId: string, kind: RiskKind, since: Date): Promise<void> {
    await this.db
      .delete(riskSignal)
      .where(
        and(eq(riskSignal.guildId, guildId), eq(riskSignal.userId, userId), eq(riskSignal.kind, kind), gte(riskSignal.occurredAt, since)),
      );
  }

  async revokeSignals(userId: string, by: string, at: Date): Promise<number> {
    const rows = await this.db
      .update(riskSignal)
      .set({ revokedAt: at, revokedBy: by })
      .where(and(eq(riskSignal.userId, userId), isNull(riskSignal.revokedAt)))
      .returning({ id: riskSignal.id });

    return rows.length;
  }

  async purge(before: Date): Promise<number> {
    const records = await this.db
      .delete(verificationRecord)
      .where(lt(verificationRecord.verifiedAt, before))
      .returning({ id: verificationRecord.id });
    await this.db.delete(riskSignal).where(lt(riskSignal.occurredAt, before));
    await this.db.delete(verificationLink).where(lt(verificationLink.expiresAt, before));

    return records.length;
  }
}
