import { and, desc, eq, gte, inArray, lt, notInArray, or, sql } from "drizzle-orm";

import type { PhaethonStore } from "@/domain/phaethon/phaethon-store.ts";
import {
  PRESENCE_STATUSES,
  type EdgeSnapshot,
  type GameKind,
  type GameTotal,
  type IdentityChangeCount,
  type IdentityEvent,
  type IdentityKind,
  type MemberHourRow,
  type ActiveDays,
  type AvatarSnapshot,
  type BehaviorTraits,
  type EdgeSummary,
  type LongRetention,
  type PhaethonBatch,
  type TrustFactor,
  type TrustProfile,
  type TrustRecord,
  type PresenceStatus,
  type PresenceTotals,
} from "@/domain/phaethon/phaethon-types.ts";
import type { Database } from "../connection.ts";
import {
  identityEvent,
  memberHourDaily,
  phaethonAlert,
  phaethonAvatar,
  phaethonTrust,
  phaethonReview,
  presenceGameDaily,
  presenceStatusDaily,
  socialEdgeDaily,
} from "../schema/index.ts";

const BATCH_SIZE = 500;
const NAME_KINDS = ["nickname", "username", "display-name", "avatar"];

const toTrust = (row: typeof phaethonTrust.$inferSelect): TrustRecord => ({
  guildId: row.guildId,
  memberId: row.memberId,
  score: row.score,
  profile: row.profile as TrustProfile,
  secondary: (row.secondary as TrustProfile | null) ?? null,
  confidence: row.confidence,
  traits: row.traits as BehaviorTraits,
  factors: row.factors as TrustFactor[],
  computedAt: row.computedAt,
});

export class PostgresPhaethonStore implements PhaethonStore {
  constructor(private readonly db: Database) {}

  async add(batch: PhaethonBatch): Promise<void> {
    // One transaction: the counters are additive, so a batch written halfway and retried would be counted twice.
    await this.db.transaction(async (tx) => {
      for (const rows of chunks(
        mergeBy(
          batch.edges,
          (r) => `${r.guildId}:${r.memberId}:${r.targetId}:${r.day}`,
          (a, b) => ({
            ...a,
            replies: a.replies + b.replies,
            mentions: a.mentions + b.mentions,
            reactions: a.reactions + b.reactions,
            voiceSeconds: a.voiceSeconds + b.voiceSeconds,
          }),
        ),
      )) {
        await tx
          .insert(socialEdgeDaily)
          .values(rows)
          .onConflictDoUpdate({
            target: [socialEdgeDaily.guildId, socialEdgeDaily.memberId, socialEdgeDaily.targetId, socialEdgeDaily.day],
            set: {
              replies: sql`${socialEdgeDaily.replies} + excluded.replies`,
              mentions: sql`${socialEdgeDaily.mentions} + excluded.mentions`,
              reactions: sql`${socialEdgeDaily.reactions} + excluded.reactions`,
              voiceSeconds: sql`${socialEdgeDaily.voiceSeconds} + excluded.voice_seconds`,
            },
          });
      }

      for (const rows of chunks(
        mergeBy(
          batch.hours,
          (r) => `${r.guildId}:${r.memberId}:${r.day}:${r.hour}`,
          (a, b) => ({
            ...a,
            messages: a.messages + b.messages,
          }),
        ),
      )) {
        await tx
          .insert(memberHourDaily)
          .values(rows)
          .onConflictDoUpdate({
            target: [memberHourDaily.guildId, memberHourDaily.memberId, memberHourDaily.day, memberHourDaily.hour],
            set: { messages: sql`${memberHourDaily.messages} + excluded.messages` },
          });
      }

      for (const rows of chunks(
        mergeBy(
          batch.statuses,
          (r) => `${r.guildId}:${r.memberId}:${r.day}:${r.status}`,
          (a, b) => ({
            ...a,
            seconds: a.seconds + b.seconds,
          }),
        ),
      )) {
        await tx
          .insert(presenceStatusDaily)
          .values(rows)
          .onConflictDoUpdate({
            target: [presenceStatusDaily.guildId, presenceStatusDaily.memberId, presenceStatusDaily.day, presenceStatusDaily.status],
            set: { seconds: sql`${presenceStatusDaily.seconds} + excluded.seconds` },
          });
      }

      for (const rows of chunks(
        mergeBy(
          batch.games,
          (r) => `${r.guildId}:${r.memberId}:${r.day}:${r.kind}:${r.name}`,
          (a, b) => ({
            ...a,
            seconds: a.seconds + b.seconds,
            applicationId: a.applicationId ?? b.applicationId ?? null,
          }),
        ),
      )) {
        await tx
          .insert(presenceGameDaily)
          .values(rows)
          .onConflictDoUpdate({
            target: [
              presenceGameDaily.guildId,
              presenceGameDaily.memberId,
              presenceGameDaily.day,
              presenceGameDaily.kind,
              presenceGameDaily.name,
            ],
            set: {
              seconds: sql`${presenceGameDaily.seconds} + excluded.seconds`,
              applicationId: sql`coalesce(excluded.application_id, ${presenceGameDaily.applicationId})`,
            },
          });
      }

      for (const rows of chunks(batch.identity)) {
        await tx
          .insert(identityEvent)
          .values(
            rows.map((event) => ({
              id: event.id,
              guildId: event.guildId,
              memberId: event.memberId,
              kind: event.kind,
              oldValue: event.oldValue,
              newValue: event.newValue,
              occurredAt: event.at,
            })),
          )
          .onConflictDoNothing();
      }
    });
  }

  async edgesForMember(guildId: string, memberId: string, sinceDay: string): Promise<readonly EdgeSnapshot[]> {
    return this.db
      .select()
      .from(socialEdgeDaily)
      .where(
        and(
          eq(socialEdgeDaily.guildId, guildId),
          gte(socialEdgeDaily.day, sinceDay),
          or(eq(socialEdgeDaily.memberId, memberId), eq(socialEdgeDaily.targetId, memberId)),
        ),
      );
  }

  async edgesBetween(guildId: string, leftId: string, rightId: string, sinceDay: string): Promise<readonly EdgeSnapshot[]> {
    return this.db
      .select()
      .from(socialEdgeDaily)
      .where(
        and(
          eq(socialEdgeDaily.guildId, guildId),
          gte(socialEdgeDaily.day, sinceDay),
          or(
            and(eq(socialEdgeDaily.memberId, leftId), eq(socialEdgeDaily.targetId, rightId)),
            and(eq(socialEdgeDaily.memberId, rightId), eq(socialEdgeDaily.targetId, leftId)),
          ),
        ),
      );
  }

  async contactIds(guildId: string, memberId: string, sinceDay: string): Promise<readonly string[]> {
    const other = sql<string>`case when ${socialEdgeDaily.memberId} = ${memberId} then ${socialEdgeDaily.targetId} else ${socialEdgeDaily.memberId} end`;
    const rows = await this.db
      .selectDistinct({ id: other })
      .from(socialEdgeDaily)
      .where(
        and(
          eq(socialEdgeDaily.guildId, guildId),
          gte(socialEdgeDaily.day, sinceDay),
          or(eq(socialEdgeDaily.memberId, memberId), eq(socialEdgeDaily.targetId, memberId)),
        ),
      );

    return rows.map((row) => row.id);
  }

  async hoursForMember(guildId: string, memberId: string, sinceDay: string): Promise<readonly number[]> {
    const rows = await this.db
      .select({ hour: memberHourDaily.hour, value: sql<number>`sum(${memberHourDaily.messages})`.mapWith(Number) })
      .from(memberHourDaily)
      .where(and(eq(memberHourDaily.guildId, guildId), eq(memberHourDaily.memberId, memberId), gte(memberHourDaily.day, sinceDay)))
      .groupBy(memberHourDaily.hour);
    const hours = Array.from({ length: 24 }, () => 0);

    for (const { hour, value } of rows) {
      hours[hour] = value;
    }

    return hours;
  }

  async edgeSummaries(guildId: string, sinceDay: string): Promise<readonly EdgeSummary[]> {
    const interactions = sql<number>`sum(${socialEdgeDaily.replies} + ${socialEdgeDaily.mentions} + ${socialEdgeDaily.reactions})`.mapWith(
      Number,
    );
    const [outgoing, incoming] = await Promise.all([
      this.db
        .select({
          memberId: socialEdgeDaily.memberId,
          contacts: sql<number>`count(distinct ${socialEdgeDaily.targetId})`.mapWith(Number),
          total: interactions,
        })
        .from(socialEdgeDaily)
        .where(and(eq(socialEdgeDaily.guildId, guildId), gte(socialEdgeDaily.day, sinceDay)))
        .groupBy(socialEdgeDaily.memberId),
      this.db
        .select({ memberId: socialEdgeDaily.targetId, total: interactions })
        .from(socialEdgeDaily)
        .where(and(eq(socialEdgeDaily.guildId, guildId), gte(socialEdgeDaily.day, sinceDay)))
        .groupBy(socialEdgeDaily.targetId),
    ]);
    const summaries = new Map<string, { contacts: number; sent: number; received: number }>();
    const entry = (memberId: string) =>
      summaries.get(memberId) ?? summaries.set(memberId, { contacts: 0, sent: 0, received: 0 }).get(memberId)!;

    for (const row of outgoing) {
      Object.assign(entry(row.memberId), { contacts: row.contacts, sent: row.total });
    }

    for (const row of incoming) {
      entry(row.memberId).received = row.total;
    }

    return [...summaries.entries()].map(([memberId, value]) => ({ memberId, ...value }));
  }

  async activeDays(guildId: string, sinceDay: string): Promise<readonly ActiveDays[]> {
    return this.db
      .select({ memberId: memberHourDaily.memberId, days: sql<number>`count(distinct ${memberHourDaily.day})`.mapWith(Number) })
      .from(memberHourDaily)
      .where(and(eq(memberHourDaily.guildId, guildId), gte(memberHourDaily.day, sinceDay)))
      .groupBy(memberHourDaily.memberId);
  }

  async hoursByMember(guildId: string, sinceDay: string): Promise<readonly MemberHourRow[]> {
    return this.db
      .select({
        memberId: memberHourDaily.memberId,
        hour: memberHourDaily.hour,
        messages: sql<number>`sum(${memberHourDaily.messages})`.mapWith(Number),
      })
      .from(memberHourDaily)
      .where(and(eq(memberHourDaily.guildId, guildId), gte(memberHourDaily.day, sinceDay)))
      .groupBy(memberHourDaily.memberId, memberHourDaily.hour);
  }

  async presenceForMember(guildId: string, memberId: string, sinceDay: string): Promise<PresenceTotals> {
    const rows = await this.db
      .select({
        status: presenceStatusDaily.status,
        seconds: sql<number>`sum(${presenceStatusDaily.seconds})`.mapWith(Number),
      })
      .from(presenceStatusDaily)
      .where(
        and(eq(presenceStatusDaily.guildId, guildId), eq(presenceStatusDaily.memberId, memberId), gte(presenceStatusDaily.day, sinceDay)),
      )
      .groupBy(presenceStatusDaily.status);
    const totals = Object.fromEntries(PRESENCE_STATUSES.map((status) => [status, 0])) as Record<PresenceStatus, number>;

    for (const { status, seconds } of rows) {
      if (status in totals) {
        totals[status as PresenceStatus] = seconds;
      }
    }

    return totals;
  }

  async gamesForMember(guildId: string, memberId: string, sinceDay: string, limit: number): Promise<readonly GameTotal[]> {
    const total = sql<number>`sum(${presenceGameDaily.seconds})`;
    const rows = await this.db
      .select({ name: presenceGameDaily.name, kind: presenceGameDaily.kind, seconds: total.mapWith(Number) })
      .from(presenceGameDaily)
      .where(and(eq(presenceGameDaily.guildId, guildId), eq(presenceGameDaily.memberId, memberId), gte(presenceGameDaily.day, sinceDay)))
      .groupBy(presenceGameDaily.name, presenceGameDaily.kind)
      .orderBy(desc(total), presenceGameDaily.name)
      .limit(limit);

    return rows.map((row) => ({ ...row, kind: row.kind as GameKind }));
  }

  async membersPlaying(guildId: string, sinceDay: string, query: string): Promise<readonly string[]> {
    const pattern = `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
    const rows = await this.db
      .selectDistinct({ memberId: presenceGameDaily.memberId })
      .from(presenceGameDaily)
      .where(
        and(eq(presenceGameDaily.guildId, guildId), gte(presenceGameDaily.day, sinceDay), sql`${presenceGameDaily.name} ILIKE ${pattern}`),
      );

    return rows.map((row) => row.memberId);
  }

  async identityHistory(guildId: string, memberId: string, limit: number): Promise<readonly IdentityEvent[]> {
    const rows = await this.db
      .select()
      .from(identityEvent)
      .where(and(eq(identityEvent.guildId, guildId), eq(identityEvent.memberId, memberId)))
      .orderBy(desc(identityEvent.occurredAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      guildId: row.guildId,
      memberId: row.memberId,
      kind: row.kind as IdentityKind,
      oldValue: row.oldValue,
      newValue: row.newValue,
      at: row.occurredAt,
    }));
  }

  async identityChangeCounts(guildId: string, since: Date): Promise<readonly IdentityChangeCount[]> {
    return this.db
      .select({
        memberId: identityEvent.memberId,
        count: sql<number>`count(*)`.mapWith(Number),
      })
      .from(identityEvent)
      .where(and(eq(identityEvent.guildId, guildId), gte(identityEvent.occurredAt, since), inArray(identityEvent.kind, NAME_KINDS)))
      .groupBy(identityEvent.memberId);
  }

  async replaceTrust(guildId: string, records: readonly TrustRecord[]): Promise<void> {
    for (const rows of chunks(records)) {
      await this.db
        .insert(phaethonTrust)
        .values(rows.map((row) => ({ ...row, factors: [...row.factors], traits: { ...row.traits } })))
        .onConflictDoUpdate({
          target: [phaethonTrust.guildId, phaethonTrust.memberId],
          set: {
            score: sql`excluded.score`,
            profile: sql`excluded.profile`,
            secondary: sql`excluded.secondary`,
            confidence: sql`excluded.confidence`,
            traits: sql`excluded.traits`,
            factors: sql`excluded.factors`,
            computedAt: sql`excluded.computed_at`,
          },
        });
    }

    const kept = records.map((row) => row.memberId);
    await this.db
      .delete(phaethonTrust)
      .where(
        kept.length === 0
          ? eq(phaethonTrust.guildId, guildId)
          : and(eq(phaethonTrust.guildId, guildId), notInArray(phaethonTrust.memberId, kept)),
      );
  }

  async lowTrust(guildId: string, below: number, limit: number): Promise<readonly TrustRecord[]> {
    const rows = await this.db
      .select()
      .from(phaethonTrust)
      .where(and(eq(phaethonTrust.guildId, guildId), lt(phaethonTrust.score, below)))
      .orderBy(phaethonTrust.score, phaethonTrust.memberId)
      .limit(limit);

    return rows.map(toTrust);
  }

  async trustOf(guildId: string, memberId: string): Promise<TrustRecord | null> {
    const [row] = await this.db
      .select()
      .from(phaethonTrust)
      .where(and(eq(phaethonTrust.guildId, guildId), eq(phaethonTrust.memberId, memberId)));

    return row ? toTrust(row) : null;
  }

  async saveAvatar(avatar: AvatarSnapshot): Promise<boolean> {
    const inserted = await this.db.insert(phaethonAvatar).values(avatar).onConflictDoNothing().returning({ hash: phaethonAvatar.hash });

    return inserted.length > 0;
  }

  async hasAvatar(guildId: string, memberId: string, hash: string): Promise<boolean> {
    const rows = await this.db
      .select({ hash: phaethonAvatar.hash })
      .from(phaethonAvatar)
      .where(and(eq(phaethonAvatar.guildId, guildId), eq(phaethonAvatar.memberId, memberId), eq(phaethonAvatar.hash, hash)));

    return rows.length > 0;
  }

  async avatarCount(guildId: string, memberId: string): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(phaethonAvatar)
      .where(and(eq(phaethonAvatar.guildId, guildId), eq(phaethonAvatar.memberId, memberId)));

    return row?.count ?? 0;
  }

  async claimAlert(guildId: string, key: string, at: Date): Promise<boolean> {
    const inserted = await this.db
      .insert(phaethonAlert)
      .values({ guildId, key, createdAt: at })
      .onConflictDoNothing()
      .returning({ key: phaethonAlert.key });

    return inserted.length > 0;
  }

  async deleteMember(guildId: string, memberId: string): Promise<void> {
    await this.db
      .delete(socialEdgeDaily)
      .where(and(eq(socialEdgeDaily.guildId, guildId), or(eq(socialEdgeDaily.memberId, memberId), eq(socialEdgeDaily.targetId, memberId))));
    await this.db.delete(memberHourDaily).where(and(eq(memberHourDaily.guildId, guildId), eq(memberHourDaily.memberId, memberId)));
    await this.db
      .delete(presenceStatusDaily)
      .where(and(eq(presenceStatusDaily.guildId, guildId), eq(presenceStatusDaily.memberId, memberId)));
    await this.db.delete(presenceGameDaily).where(and(eq(presenceGameDaily.guildId, guildId), eq(presenceGameDaily.memberId, memberId)));
    await this.db.delete(identityEvent).where(and(eq(identityEvent.guildId, guildId), eq(identityEvent.memberId, memberId)));
    await this.db.delete(phaethonTrust).where(and(eq(phaethonTrust.guildId, guildId), eq(phaethonTrust.memberId, memberId)));
    await this.db.delete(phaethonAvatar).where(and(eq(phaethonAvatar.guildId, guildId), eq(phaethonAvatar.memberId, memberId)));
    // Clés d'alerte : `genre:membre[:jour]`.
    await this.db
      .delete(phaethonAlert)
      .where(and(eq(phaethonAlert.guildId, guildId), sql`split_part(${phaethonAlert.key}, ':', 2) = ${memberId}`));
    // Décisions prises depuis le panneau sur ce compte.
    await this.db.delete(phaethonReview).where(and(eq(phaethonReview.guildId, guildId), eq(phaethonReview.memberId, memberId)));
  }

  async purgeBefore(day: string, cutoff: Date, retention: LongRetention): Promise<number> {
    let removed = 0;

    for (const table of [socialEdgeDaily, memberHourDaily, presenceStatusDaily, presenceGameDaily]) {
      const rows = await this.db.delete(table).where(lt(table.day, day)).returning({ day: table.day });
      removed += rows.length;
    }

    const identity = await this.db
      .delete(identityEvent)
      .where(lt(identityEvent.occurredAt, retention.identityBefore))
      .returning({ id: identityEvent.id });
    const alerts = await this.db.delete(phaethonAlert).where(lt(phaethonAlert.createdAt, cutoff)).returning({ key: phaethonAlert.key });

    const reviews = await this.db
      .delete(phaethonReview)
      .where(lt(phaethonReview.reviewedAt, cutoff))
      .returning({ memberId: phaethonReview.memberId });

    const avatars = await this.db
      .delete(phaethonAvatar)
      .where(lt(phaethonAvatar.capturedAt, retention.avatarsBefore))
      .returning({ hash: phaethonAvatar.hash });

    return removed + identity.length + alerts.length + reviews.length + avatars.length;
  }
}

function* chunks<T>(rows: readonly T[]): Generator<T[]> {
  for (let start = 0; start < rows.length; start += BATCH_SIZE) {
    yield rows.slice(start, start + BATCH_SIZE);
  }
}

/** Un `INSERT ... ON CONFLICT` ne tolère pas deux fois la même clé dans un lot. */
function mergeBy<T>(rows: readonly T[], keyOf: (row: T) => string, combine: (a: T, b: T) => T): T[] {
  const merged = new Map<string, T>();

  for (const row of rows) {
    const key = keyOf(row);
    const current = merged.get(key);
    merged.set(key, current ? combine(current, row) : row);
  }

  return [...merged.values()];
}
