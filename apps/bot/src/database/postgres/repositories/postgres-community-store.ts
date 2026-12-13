import { and, desc, eq, gt, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import {
  countingSettings,
  memberXp,
  messageLogSettings,
  randomEventSettings,
  suggestion,
  suggestionSettings,
  tempVoice,
  tempVoiceSettings,
} from "@/database/postgres/schema/index.ts";
import type { CommunityStore } from "@/domain/community/community-store.ts";
import { EVENT_KINDS } from "@/domain/community/random-events.ts";
import { MAX_XP } from "@/domain/community/xp.ts";
import {
  DEFAULT_COMMUNITY_SETTINGS,
  LOG_EVENTS,
  type CommunitySettings,
  type SuggestionRecord,
  type TempVoiceChannel,
} from "@/domain/community/community-types.ts";

const toSuggestion = (row: typeof suggestion.$inferSelect): SuggestionRecord => ({
  id: row.id,
  guildId: row.guildId,
  authorId: row.authorId,
  channelId: row.channelId,
  messageId: row.messageId,
  createdAt: row.createdAt,
});

const toVoice = (row: typeof tempVoice.$inferSelect): TempVoiceChannel => ({
  channelId: row.channelId,
  guildId: row.guildId,
  ownerId: row.ownerId,
  createdAt: row.createdAt,
});

/** Communauté sur PostgreSQL. Les trois tables de réglages sont écrites par le panneau (fonctions `panel_set_*`). */
export class PostgresCommunityStore implements CommunityStore {
  constructor(private readonly db: Database) {}

  async settings(guildId: string): Promise<CommunitySettings> {
    const [suggestions] = await this.db.select().from(suggestionSettings).where(eq(suggestionSettings.guildId, guildId));
    const [voice] = await this.db.select().from(tempVoiceSettings).where(eq(tempVoiceSettings.guildId, guildId));
    const [messageLog] = await this.db.select().from(messageLogSettings).where(eq(messageLogSettings.guildId, guildId));
    const [events] = await this.db.select().from(randomEventSettings).where(eq(randomEventSettings.guildId, guildId));
    const [counting] = await this.db.select().from(countingSettings).where(eq(countingSettings.guildId, guildId));

    return {
      counting: { channelId: counting?.channelId ?? null },
      suggestions: suggestions
        ? { enabled: suggestions.enabled, channelId: suggestions.channelId }
        : DEFAULT_COMMUNITY_SETTINGS.suggestions,
      voice: voice
        ? { enabled: voice.enabled, hubChannelId: voice.hubChannelId, nameTemplate: voice.nameTemplate, userLimit: voice.userLimit }
        : DEFAULT_COMMUNITY_SETTINGS.voice,
      messageLog: messageLog
        ? {
            enabled: messageLog.enabled,
            channelId: messageLog.channelId,
            events: LOG_EVENTS.filter((event) => messageLog.logEvents.includes(event)),
          }
        : DEFAULT_COMMUNITY_SETTINGS.messageLog,
      events: events
        ? {
            enabled: events.enabled,
            channelId: events.channelId,
            intervalMinutes: events.intervalMinutes,
            kinds: EVENT_KINDS.filter((kind) => events.kinds.includes(kind)),
            moneyReward: events.moneyReward,
            xpReward: events.xpReward,
          }
        : DEFAULT_COMMUNITY_SETTINGS.events,
    };
  }

  async setCountingChannel(guildId: string, channelId: string | null): Promise<void> {
    if (channelId === null) {
      await this.db.delete(countingSettings).where(eq(countingSettings.guildId, guildId));
      return;
    }

    await this.db
      .insert(countingSettings)
      .values({ guildId, channelId })
      .onConflictDoUpdate({ target: countingSettings.guildId, set: { channelId, updatedAt: sql`now()` } });
  }

  async addSuggestion(record: SuggestionRecord): Promise<void> {
    await this.db.insert(suggestion).values(record);
  }

  async lastSuggestionAt(guildId: string, authorId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ createdAt: suggestion.createdAt })
      .from(suggestion)
      .where(and(eq(suggestion.guildId, guildId), eq(suggestion.authorId, authorId)))
      .orderBy(desc(suggestion.createdAt))
      .limit(1);

    return row?.createdAt ?? null;
  }

  async suggestionByMessage(messageId: string): Promise<SuggestionRecord | null> {
    const [row] = await this.db.select().from(suggestion).where(eq(suggestion.messageId, messageId)).limit(1);

    return row ? toSuggestion(row) : null;
  }

  async purgeSuggestions(before: Date): Promise<number> {
    const removed = await this.db.delete(suggestion).where(lt(suggestion.createdAt, before)).returning({ id: suggestion.id });

    return removed.length;
  }

  async forgetSuggestions(guildId: string, authorId: string): Promise<void> {
    await this.db.delete(suggestion).where(and(eq(suggestion.guildId, guildId), eq(suggestion.authorId, authorId)));
  }

  async addTempVoice(channel: TempVoiceChannel): Promise<void> {
    await this.db.insert(tempVoice).values(channel).onConflictDoNothing();
  }

  async tempVoice(channelId: string): Promise<TempVoiceChannel | null> {
    const [row] = await this.db.select().from(tempVoice).where(eq(tempVoice.channelId, channelId));

    return row ? toVoice(row) : null;
  }

  async tempVoiceOwnedBy(guildId: string, ownerId: string): Promise<TempVoiceChannel | null> {
    const [row] = await this.db
      .select()
      .from(tempVoice)
      .where(and(eq(tempVoice.guildId, guildId), eq(tempVoice.ownerId, ownerId)))
      .limit(1);

    return row ? toVoice(row) : null;
  }

  async removeTempVoice(channelId: string): Promise<boolean> {
    const removed = await this.db.delete(tempVoice).where(eq(tempVoice.channelId, channelId)).returning({ id: tempVoice.channelId });

    return removed.length > 0;
  }

  async allTempVoice(): Promise<readonly TempVoiceChannel[]> {
    return (await this.db.select().from(tempVoice)).map(toVoice);
  }

  async addXp(guildId: string, memberId: string, amount: number): Promise<number> {
    const [row] = await this.db
      .insert(memberXp)
      .values({ guildId, memberId, xp: Math.min(amount, MAX_XP) })
      .onConflictDoUpdate({
        target: [memberXp.guildId, memberXp.memberId],
        set: { xp: sql`least(${memberXp.xp} + ${amount}, ${MAX_XP})`, updatedAt: sql`now()` },
      })
      .returning({ xp: memberXp.xp });

    return row?.xp ?? 0;
  }

  async xpOf(guildId: string, memberId: string): Promise<Readonly<{ xp: number; rank: number }> | null> {
    const [row] = await this.db
      .select({ xp: memberXp.xp })
      .from(memberXp)
      .where(and(eq(memberXp.guildId, guildId), eq(memberXp.memberId, memberId)));

    if (!row || row.xp <= 0) {
      return null;
    }

    const [better] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(memberXp)
      .where(and(eq(memberXp.guildId, guildId), gt(memberXp.xp, row.xp)));

    return { xp: row.xp, rank: (better?.count ?? 0) + 1 };
  }

  async forgetXp(guildId: string, memberId: string): Promise<void> {
    await this.db.delete(memberXp).where(and(eq(memberXp.guildId, guildId), eq(memberXp.memberId, memberId)));
  }
}
