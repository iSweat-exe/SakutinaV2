import { and, eq, like, or, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { marriage, marriageMember, socialAction, socialCount, socialGif, socialSettings } from "@/database/postgres/schema/index.ts";
import { SocialError } from "@/domain/social/social-error.ts";
import type { SocialStore } from "@/domain/social/social-store.ts";
import {
  DEFAULT_SOCIAL_SETTINGS,
  DIRECT_MESSAGE_SCOPE_PREFIX,
  isSocialAction,
  type Marriage,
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
    await this.db.delete(marriage).where(or(eq(marriage.memberA, memberId), eq(marriage.memberB, memberId)));
  }

  async forgetDirectMessages(memberId: string): Promise<void> {
    await this.db
      .delete(socialCount)
      .where(and(like(socialCount.guildId, `${DIRECT_MESSAGE_SCOPE_PREFIX}%`), eq(socialCount.memberId, memberId)));
  }
}
