import { and, asc, count, desc, eq, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  engagementSettings,
  giveaway,
  giveawayEntry,
  memberBirthday,
  starboardPost,
  stickyMessage,
} from "@/database/postgres/schema/index.ts";
import type { EngagementStore } from "@/domain/engagement/engagement-store.ts";
import type {
  Birthday,
  EngagementSettings,
  Giveaway,
  GiveawayStatus,
  NewGiveaway,
  StarboardPost,
  Sticky,
} from "@/domain/engagement/engagement-types.ts";

type GiveawayRow = typeof giveaway.$inferSelect;
type BirthdayRow = typeof memberBirthday.$inferSelect;

const toGiveaway = (row: GiveawayRow): Giveaway => ({
  id: row.id,
  guildId: row.guildId,
  channelId: row.channelId,
  messageId: row.messageId,
  hostId: row.hostId,
  prize: row.prize,
  coins: row.coins,
  winners: row.winners,
  requiredRoleId: row.requiredRoleId,
  endsAt: row.endsAt,
  status: row.status as GiveawayStatus,
  winnerIds: row.winnerIds,
});

const toBirthday = (row: BirthdayRow): Birthday => ({
  guildId: row.guildId,
  memberId: row.memberId,
  month: row.month,
  day: row.day,
  year: row.year,
  lastCelebrated: row.lastCelebrated,
  roleGiven: row.roleGiven,
});

/** Messages épinglés, anniversaires, starboard et giveaways sur PostgreSQL. */
export class PostgresEngagementStore implements EngagementStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<EngagementSettings> {
    const [row] = await this.db.select().from(engagementSettings).where(eq(engagementSettings.guildId, guildId));

    return {
      guildId,
      starboardChannelId: row?.starboardChannelId ?? null,
      starboardThreshold: row?.starboardThreshold ?? 3,
      starboardEmoji: row?.starboardEmoji ?? "⭐",
      birthdayChannelId: row?.birthdayChannelId ?? null,
      birthdayRoleId: row?.birthdayRoleId ?? null,
    };
  }

  async saveSettings(settings: EngagementSettings): Promise<void> {
    const values = {
      starboardChannelId: settings.starboardChannelId,
      starboardThreshold: settings.starboardThreshold,
      starboardEmoji: settings.starboardEmoji,
      birthdayChannelId: settings.birthdayChannelId,
      birthdayRoleId: settings.birthdayRoleId,
      updatedAt: new Date(),
    };

    await this.db
      .insert(engagementSettings)
      .values({ guildId: settings.guildId, ...values })
      .onConflictDoUpdate({ target: engagementSettings.guildId, set: values });
  }

  async stickies(guildId: string): Promise<readonly Sticky[]> {
    return this.db
      .select({
        guildId: stickyMessage.guildId,
        channelId: stickyMessage.channelId,
        content: stickyMessage.content,
        lastMessageId: stickyMessage.lastMessageId,
      })
      .from(stickyMessage)
      .where(eq(stickyMessage.guildId, guildId));
  }

  async saveSticky(guildId: string, channelId: string, content: string, limit: number): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Serialises writers of one guild so the limit cannot be exceeded by two simultaneous commands.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`sticky:${guildId}`}))`);

      const [existing] = await tx
        .select({ channelId: stickyMessage.channelId })
        .from(stickyMessage)
        .where(and(eq(stickyMessage.guildId, guildId), eq(stickyMessage.channelId, channelId)));
      const [total] = await tx.select({ value: count() }).from(stickyMessage).where(eq(stickyMessage.guildId, guildId));

      if (!existing && (total?.value ?? 0) >= limit) {
        return false;
      }

      await tx
        .insert(stickyMessage)
        .values({ guildId, channelId, content })
        .onConflictDoUpdate({ target: [stickyMessage.guildId, stickyMessage.channelId], set: { content, updatedAt: new Date() } });

      return true;
    });
  }

  async removeSticky(guildId: string, channelId: string): Promise<boolean> {
    const removed = await this.db
      .delete(stickyMessage)
      .where(and(eq(stickyMessage.guildId, guildId), eq(stickyMessage.channelId, channelId)))
      .returning({ channelId: stickyMessage.channelId });

    return removed.length > 0;
  }

  async setStickyMessage(guildId: string, channelId: string, messageId: string | null): Promise<void> {
    await this.db
      .update(stickyMessage)
      .set({ lastMessageId: messageId })
      .where(and(eq(stickyMessage.guildId, guildId), eq(stickyMessage.channelId, channelId)));
  }

  async birthday(guildId: string, memberId: string): Promise<Birthday | null> {
    const [row] = await this.db
      .select()
      .from(memberBirthday)
      .where(and(eq(memberBirthday.guildId, guildId), eq(memberBirthday.memberId, memberId)));

    return row ? toBirthday(row) : null;
  }

  async saveBirthday(guildId: string, memberId: string, month: number, day: number, year: number | null): Promise<void> {
    await this.db
      .insert(memberBirthday)
      .values({ guildId, memberId, month, day, year })
      .onConflictDoUpdate({ target: [memberBirthday.guildId, memberBirthday.memberId], set: { month, day, year } });
  }

  async removeBirthday(guildId: string, memberId: string): Promise<boolean> {
    const removed = await this.db
      .delete(memberBirthday)
      .where(and(eq(memberBirthday.guildId, guildId), eq(memberBirthday.memberId, memberId)))
      .returning({ memberId: memberBirthday.memberId });

    return removed.length > 0;
  }

  async birthdaysOn(dates: readonly (readonly [number, number])[], today: string, limit: number): Promise<readonly Birthday[]> {
    const onDate = or(...dates.map(([month, day]) => and(eq(memberBirthday.month, month), eq(memberBirthday.day, day))));
    const rows = await this.db
      .select()
      .from(memberBirthday)
      .where(and(onDate, or(sql`${memberBirthday.lastCelebrated} IS NULL`, ne(memberBirthday.lastCelebrated, today))))
      .orderBy(asc(memberBirthday.guildId))
      .limit(limit);

    return rows.map(toBirthday);
  }

  async markCelebrated(guildId: string, memberId: string, today: string, roleGiven: boolean): Promise<void> {
    await this.db
      .update(memberBirthday)
      .set({ lastCelebrated: today, roleGiven })
      .where(and(eq(memberBirthday.guildId, guildId), eq(memberBirthday.memberId, memberId)));
  }

  async expiredBirthdayRoles(today: string, limit: number): Promise<readonly Birthday[]> {
    const rows = await this.db
      .select()
      .from(memberBirthday)
      .where(and(eq(memberBirthday.roleGiven, true), isNotNull(memberBirthday.lastCelebrated), lt(memberBirthday.lastCelebrated, today)))
      .limit(limit);

    return rows.map(toBirthday);
  }

  async clearBirthdayRole(guildId: string, memberId: string): Promise<void> {
    await this.db
      .update(memberBirthday)
      .set({ roleGiven: false })
      .where(and(eq(memberBirthday.guildId, guildId), eq(memberBirthday.memberId, memberId)));
  }

  async birthdays(guildId: string, limit: number): Promise<readonly Birthday[]> {
    const rows = await this.db.select().from(memberBirthday).where(eq(memberBirthday.guildId, guildId)).limit(limit);

    return rows.map(toBirthday);
  }

  async starboardPost(guildId: string, sourceMessageId: string): Promise<StarboardPost | null> {
    const [row] = await this.db
      .select()
      .from(starboardPost)
      .where(and(eq(starboardPost.guildId, guildId), eq(starboardPost.sourceMessageId, sourceMessageId)));

    return row ? { guildId, sourceMessageId, boardMessageId: row.boardMessageId, stars: row.stars } : null;
  }

  async saveStarboardPost(post: StarboardPost): Promise<boolean> {
    const inserted = await this.db
      .insert(starboardPost)
      .values({ guildId: post.guildId, sourceMessageId: post.sourceMessageId, boardMessageId: post.boardMessageId, stars: post.stars })
      .onConflictDoNothing()
      .returning({ id: starboardPost.sourceMessageId });

    return inserted.length > 0;
  }

  async updateStars(guildId: string, sourceMessageId: string, stars: number): Promise<void> {
    await this.db
      .update(starboardPost)
      .set({ stars })
      .where(and(eq(starboardPost.guildId, guildId), eq(starboardPost.sourceMessageId, sourceMessageId)));
  }

  async removeStarboardPost(guildId: string, sourceMessageId: string): Promise<void> {
    await this.db.delete(starboardPost).where(and(eq(starboardPost.guildId, guildId), eq(starboardPost.sourceMessageId, sourceMessageId)));
  }

  async createGiveaway(input: NewGiveaway, openLimit: number): Promise<Giveaway | null> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`giveaway:${input.guildId}`}))`);

      const [open] = await tx
        .select({ value: count() })
        .from(giveaway)
        .where(and(eq(giveaway.guildId, input.guildId), eq(giveaway.status, "open")));

      if ((open?.value ?? 0) >= openLimit) {
        return null;
      }

      const [row] = await tx.insert(giveaway).values(input).returning();

      return row ? toGiveaway(row) : null;
    });
  }

  async setGiveawayMessage(id: string, messageId: string): Promise<void> {
    await this.db.update(giveaway).set({ messageId }).where(eq(giveaway.id, id));
  }

  async giveaway(id: string): Promise<Giveaway | null> {
    const [row] = await this.db.select().from(giveaway).where(eq(giveaway.id, id));

    return row ? toGiveaway(row) : null;
  }

  async giveawaysOf(guildId: string, status: GiveawayStatus, limit: number): Promise<readonly Giveaway[]> {
    const rows = await this.db
      .select()
      .from(giveaway)
      .where(and(eq(giveaway.guildId, guildId), eq(giveaway.status, status)))
      .orderBy(status === "open" ? asc(giveaway.endsAt) : desc(giveaway.endsAt))
      .limit(limit);

    return rows.map(toGiveaway);
  }

  async dueGiveaways(now: Date, limit: number): Promise<readonly Giveaway[]> {
    const rows = await this.db
      .select()
      .from(giveaway)
      .where(and(eq(giveaway.status, "open"), lt(giveaway.endsAt, new Date(now.getTime() + 1))))
      .orderBy(asc(giveaway.endsAt))
      .limit(limit);

    return rows.map(toGiveaway);
  }

  async toggleEntry(giveawayId: string, guildId: string, memberId: string): Promise<boolean | null> {
    return this.db.transaction(async (tx) => {
      // A closed giveaway takes no more entries; the row lock makes this atomic with `close`.
      const [row] = await tx.select({ status: giveaway.status }).from(giveaway).where(eq(giveaway.id, giveawayId)).for("share");

      if (!row || row.status !== "open") {
        return null;
      }

      const removed = await tx
        .delete(giveawayEntry)
        .where(and(eq(giveawayEntry.giveawayId, giveawayId), eq(giveawayEntry.memberId, memberId)))
        .returning({ memberId: giveawayEntry.memberId });

      if (removed.length > 0) {
        return false;
      }

      await tx.insert(giveawayEntry).values({ giveawayId, guildId, memberId }).onConflictDoNothing();

      return true;
    });
  }

  async entrants(giveawayId: string): Promise<readonly string[]> {
    const rows = await this.db
      .select({ memberId: giveawayEntry.memberId })
      .from(giveawayEntry)
      .where(eq(giveawayEntry.giveawayId, giveawayId));

    return rows.map((row) => row.memberId);
  }

  async entryCount(giveawayId: string): Promise<number> {
    const [row] = await this.db.select({ value: count() }).from(giveawayEntry).where(eq(giveawayEntry.giveawayId, giveawayId));

    return row?.value ?? 0;
  }

  async close(id: string, winnerIds: readonly string[]): Promise<boolean> {
    const closed = await this.db
      .update(giveaway)
      .set({ status: "ended", winnerIds: [...winnerIds] })
      .where(and(eq(giveaway.id, id), eq(giveaway.status, "open")))
      .returning({ id: giveaway.id });

    return closed.length > 0;
  }

  async cancel(id: string): Promise<boolean> {
    const cancelled = await this.db
      .update(giveaway)
      .set({ status: "cancelled" })
      .where(and(eq(giveaway.id, id), eq(giveaway.status, "open")))
      .returning({ id: giveaway.id });

    return cancelled.length > 0;
  }

  async setWinners(id: string, winnerIds: readonly string[]): Promise<void> {
    await this.db
      .update(giveaway)
      .set({ winnerIds: [...winnerIds] })
      .where(and(eq(giveaway.id, id), eq(giveaway.status, "ended")));
  }

  async purgeGiveaways(before: Date): Promise<number> {
    const removed = await this.db
      .delete(giveaway)
      .where(and(inArray(giveaway.status, ["ended", "cancelled"]), lt(giveaway.endsAt, before)))
      .returning({ id: giveaway.id });

    return removed.length;
  }

  async forgetMember(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(memberBirthday).where(and(eq(memberBirthday.guildId, guildId), eq(memberBirthday.memberId, memberId)));
    await this.db.delete(giveawayEntry).where(and(eq(giveawayEntry.guildId, guildId), eq(giveawayEntry.memberId, memberId)));
  }
}
