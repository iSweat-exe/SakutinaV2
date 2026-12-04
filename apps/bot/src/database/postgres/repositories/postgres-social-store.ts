import { and, desc, eq, like, lt, or, isNull, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  marriage,
  marriageMember,
  socialAction,
  socialBlock,
  socialCount,
  socialGif,
  socialGiven,
  socialOptout,
  socialSettings,
} from "@/database/postgres/schema/index.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import {
  DEFAULT_SOCIAL_SETTINGS,
  DIRECT_MESSAGE_SCOPE_PREFIX,
  isSocialAction,
  type CountKind,
  type Marriage,
  type MemberCounts,
  type RankedMember,
  type SocialAction,
  type SocialSettings,
} from "@/domain/social/social-types.ts";

type MarriageRow = typeof marriage.$inferSelect;

const toMarriage = (row: MarriageRow): Marriage => ({
  id: row.id,
  memberA: row.memberA,
  memberB: row.memberB,
  marriedAt: row.marriedAt,
});

/**
 * Social sur PostgreSQL. L'unicité de `marriage_member.member_id` rend le mariage atomique : si deux demandes se croisent,
 * la seconde insertion échoue et toute la transaction est annulée.
 */
export class PostgresSocialStore implements SocialStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<SocialSettings> {
    const [row] = await this.db.select().from(socialSettings).where(eq(socialSettings.guildId, guildId));

    return row
      ? { enabled: row.enabled, marriageEnabled: row.marriageEnabled, customGifsOnly: row.customGifsOnly }
      : DEFAULT_SOCIAL_SETTINGS;
  }

  async closedActions(guildId: string): Promise<ReadonlySet<SocialAction>> {
    const rows = await this.db
      .select({ action: socialAction.action })
      .from(socialAction)
      .where(and(eq(socialAction.guildId, guildId), eq(socialAction.enabled, false)));

    return new Set(rows.map((row) => row.action).filter(isSocialAction));
  }

  async customGifs(guildId: string, action: SocialAction): Promise<readonly string[]> {
    const rows = await this.db
      .select({ url: socialGif.url })
      .from(socialGif)
      .where(and(eq(socialGif.guildId, guildId), eq(socialGif.action, action)));

    return rows.map((row) => row.url);
  }

  async increment(scope: string, memberId: string, action: SocialAction): Promise<number> {
    // La colonne `guild_id` porte aussi les conversations privées (`dm:<salon>`) : aucune clé étrangère, pas de migration.
    const [row] = await this.db
      .insert(socialCount)
      .values({ guildId: scope, memberId, action, count: 1 })
      .onConflictDoUpdate({
        target: [socialCount.guildId, socialCount.memberId, socialCount.action],
        set: { count: sql`${socialCount.count} + 1` },
      })
      .returning({ count: socialCount.count });

    return row?.count ?? 1;
  }

  async incrementGiven(scope: string, memberId: string, action: SocialAction): Promise<number> {
    const [row] = await this.db
      .insert(socialGiven)
      .values({ guildId: scope, memberId, action, count: 1 })
      .onConflictDoUpdate({
        target: [socialGiven.guildId, socialGiven.memberId, socialGiven.action],
        set: { count: sql`${socialGiven.count} + 1` },
      })
      .returning({ count: socialGiven.count });

    return row?.count ?? 1;
  }

  async counts(scope: string, memberId: string): Promise<MemberCounts> {
    const read = async (table: typeof socialCount | typeof socialGiven) => {
      const rows = await this.db
        .select({ action: table.action, count: table.count })
        .from(table)
        .where(and(eq(table.guildId, scope), eq(table.memberId, memberId)));
      const result: Partial<Record<SocialAction, number>> = {};

      for (const row of rows) {
        if (isSocialAction(row.action) && row.count > 0) {
          result[row.action] = row.count;
        }
      }

      return result;
    };

    return { received: await read(socialCount), given: await read(socialGiven) };
  }

  async ranking(scope: string, kind: CountKind, action: SocialAction | null, limit: number): Promise<readonly RankedMember[]> {
    const table = kind === "received" ? socialCount : socialGiven;
    const total = sql<number>`sum(${table.count})::int`;
    const rows = await this.db
      .select({ memberId: table.memberId, total })
      .from(table)
      .where(action ? and(eq(table.guildId, scope), eq(table.action, action)) : eq(table.guildId, scope))
      .groupBy(table.memberId)
      // Même départage que le magasin en mémoire : total décroissant, puis identifiant.
      .orderBy(desc(total), table.memberId)
      .limit(limit);

    return rows.filter((row) => row.total > 0);
  }

  async isOptedOut(memberId: string): Promise<boolean> {
    const [row] = await this.db.select({ memberId: socialOptout.memberId }).from(socialOptout).where(eq(socialOptout.memberId, memberId));

    return row !== undefined;
  }

  async setOptedOut(memberId: string, optedOut: boolean): Promise<void> {
    if (optedOut) {
      await this.db.insert(socialOptout).values({ memberId }).onConflictDoNothing();
    } else {
      await this.db.delete(socialOptout).where(eq(socialOptout.memberId, memberId));
    }
  }

  async hasBlocked(blockerId: string, blockedId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ memberId: socialBlock.memberId })
      .from(socialBlock)
      .where(and(eq(socialBlock.memberId, blockerId), eq(socialBlock.blockedId, blockedId)));

    return row !== undefined;
  }

  async blockedBy(blockerId: string): Promise<readonly string[]> {
    const rows = await this.db
      .select({ blockedId: socialBlock.blockedId })
      .from(socialBlock)
      .where(eq(socialBlock.memberId, blockerId))
      .orderBy(desc(socialBlock.createdAt), socialBlock.blockedId);

    return rows.map((row) => row.blockedId);
  }

  async block(blockerId: string, blockedId: string): Promise<boolean> {
    const rows = await this.db
      .insert(socialBlock)
      .values({ memberId: blockerId, blockedId })
      .onConflictDoNothing()
      .returning({ blockedId: socialBlock.blockedId });

    return rows.length > 0;
  }

  async unblock(blockerId: string, blockedId: string): Promise<boolean> {
    const rows = await this.db
      .delete(socialBlock)
      .where(and(eq(socialBlock.memberId, blockerId), eq(socialBlock.blockedId, blockedId)))
      .returning({ blockedId: socialBlock.blockedId });

    return rows.length > 0;
  }

  async marriagesToCelebrate(year: number): Promise<readonly Marriage[]> {
    const rows = await this.db
      .select()
      .from(marriage)
      .where(or(isNull(marriage.anniversaryNotifiedYear), lt(marriage.anniversaryNotifiedYear, year)));

    return rows.map(toMarriage);
  }

  async markCelebrated(marriageId: string, year: number): Promise<void> {
    await this.db.update(marriage).set({ anniversaryNotifiedYear: year }).where(eq(marriage.id, marriageId));
  }

  async marriageOf(memberId: string): Promise<Marriage | null> {
    const [row] = await this.db
      .select({ marriage })
      .from(marriageMember)
      .innerJoin(marriage, eq(marriage.id, marriageMember.marriageId))
      .where(eq(marriageMember.memberId, memberId));

    return row ? toMarriage(row.marriage) : null;
  }

  async marry(first: string, second: string, at: Date): Promise<Marriage> {
    const id = crypto.randomUUID();

    // Une transaction : si l'un des deux époux est déjà marié, son insertion est ignorée et l'erreur annule tout.
    return this.db.transaction(async (tx) => {
      const [created] = await tx.insert(marriage).values({ id, memberA: first, memberB: second, marriedAt: at }).returning();

      const locked = await tx
        .insert(marriageMember)
        .values([
          { memberId: first, marriageId: id },
          { memberId: second, marriageId: id },
        ])
        .onConflictDoNothing()
        .returning({ memberId: marriageMember.memberId });
      const lockedIds = new Set(locked.map((row) => row.memberId));

      if (!lockedIds.has(first)) {
        throw new SocialError("already_married");
      }

      if (!lockedIds.has(second)) {
        throw new SocialError("target_married");
      }

      if (!created) {
        throw new Error("Failed to insert marriage");
      }

      return toMarriage(created);
    });
  }

  async divorce(memberId: string): Promise<Marriage | null> {
    const current = await this.marriageOf(memberId);

    if (!current) {
      return null;
    }

    // Les deux lignes de `marriage_member` partent avec le mariage (ON DELETE CASCADE).
    await this.db.delete(marriage).where(eq(marriage.id, current.id));

    return current;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(socialCount).where(and(eq(socialCount.guildId, guildId), eq(socialCount.memberId, memberId)));
    await this.db.delete(socialGiven).where(and(eq(socialGiven.guildId, guildId), eq(socialGiven.memberId, memberId)));
    // Réglages personnels (globaux) : refus des interactions et blocages posés par ce membre.
    await this.db.delete(socialOptout).where(eq(socialOptout.memberId, memberId));
    await this.db.delete(socialBlock).where(eq(socialBlock.memberId, memberId));
    await this.db.delete(marriage).where(or(eq(marriage.memberA, memberId), eq(marriage.memberB, memberId)));
  }

  async forgetDirectMessages(memberId: string): Promise<void> {
    const direct = (table: typeof socialCount | typeof socialGiven) =>
      and(like(table.guildId, `${DIRECT_MESSAGE_SCOPE_PREFIX}%`), eq(table.memberId, memberId));

    await this.db.delete(socialCount).where(direct(socialCount));
    await this.db.delete(socialGiven).where(direct(socialGiven));
  }
}
