import { DEFAULT_STARBOARD_EMOJI } from "@/domain/engagement/engagement-rules.ts";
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

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryEngagementStore implements EngagementStore {
  private readonly settingsByGuild = new Map<string, EngagementSettings>();
  private readonly stickyByKey = new Map<string, Sticky>();
  private readonly birthdaysByKey = new Map<string, Birthday>();
  private readonly posts = new Map<string, StarboardPost>();
  private readonly giveaways = new Map<string, Giveaway>();
  private readonly entries = new Map<string, Set<string>>();
  private sequence = 0;

  async settings(guildId: string): Promise<EngagementSettings> {
    return (
      this.settingsByGuild.get(guildId) ?? {
        guildId,
        starboardChannelId: null,
        starboardThreshold: 3,
        starboardEmoji: DEFAULT_STARBOARD_EMOJI,
        birthdayChannelId: null,
        birthdayRoleId: null,
      }
    );
  }

  async saveSettings(settings: EngagementSettings): Promise<void> {
    this.settingsByGuild.set(settings.guildId, settings);
  }

  async stickies(guildId: string): Promise<readonly Sticky[]> {
    return [...this.stickyByKey.values()].filter((sticky) => sticky.guildId === guildId);
  }

  async saveSticky(guildId: string, channelId: string, content: string, limit: number): Promise<boolean> {
    const key = `${guildId}:${channelId}`;
    const count = [...this.stickyByKey.values()].filter((sticky) => sticky.guildId === guildId).length;

    if (!this.stickyByKey.has(key) && count >= limit) {
      return false;
    }

    this.stickyByKey.set(key, { guildId, channelId, content, lastMessageId: this.stickyByKey.get(key)?.lastMessageId ?? null });

    return true;
  }

  async removeSticky(guildId: string, channelId: string): Promise<boolean> {
    return this.stickyByKey.delete(`${guildId}:${channelId}`);
  }

  async setStickyMessage(guildId: string, channelId: string, messageId: string | null): Promise<void> {
    const sticky = this.stickyByKey.get(`${guildId}:${channelId}`);

    if (sticky) {
      this.stickyByKey.set(`${guildId}:${channelId}`, { ...sticky, lastMessageId: messageId });
    }
  }

  async birthday(guildId: string, memberId: string): Promise<Birthday | null> {
    return this.birthdaysByKey.get(`${guildId}:${memberId}`) ?? null;
  }

  async saveBirthday(guildId: string, memberId: string, month: number, day: number, year: number | null): Promise<void> {
    const key = `${guildId}:${memberId}`;
    const previous = this.birthdaysByKey.get(key);

    this.birthdaysByKey.set(key, {
      guildId,
      memberId,
      month,
      day,
      year,
      lastCelebrated: previous?.lastCelebrated ?? null,
      roleGiven: previous?.roleGiven ?? false,
    });
  }

  async removeBirthday(guildId: string, memberId: string): Promise<boolean> {
    return this.birthdaysByKey.delete(`${guildId}:${memberId}`);
  }

  async birthdaysOn(dates: readonly (readonly [number, number])[], today: string, limit: number): Promise<readonly Birthday[]> {
    return [...this.birthdaysByKey.values()]
      .filter((entry) => dates.some(([month, day]) => entry.month === month && entry.day === day) && entry.lastCelebrated !== today)
      .slice(0, limit);
  }

  async markCelebrated(guildId: string, memberId: string, today: string, roleGiven: boolean): Promise<void> {
    const entry = this.birthdaysByKey.get(`${guildId}:${memberId}`);

    if (entry) {
      this.birthdaysByKey.set(`${guildId}:${memberId}`, { ...entry, lastCelebrated: today, roleGiven });
    }
  }

  async expiredBirthdayRoles(today: string, limit: number): Promise<readonly Birthday[]> {
    return [...this.birthdaysByKey.values()]
      .filter((entry) => entry.roleGiven && entry.lastCelebrated !== null && entry.lastCelebrated < today)
      .slice(0, limit);
  }

  async clearBirthdayRole(guildId: string, memberId: string): Promise<void> {
    const entry = this.birthdaysByKey.get(`${guildId}:${memberId}`);

    if (entry) {
      this.birthdaysByKey.set(`${guildId}:${memberId}`, { ...entry, roleGiven: false });
    }
  }

  async birthdays(guildId: string, limit: number): Promise<readonly Birthday[]> {
    return [...this.birthdaysByKey.values()].filter((entry) => entry.guildId === guildId).slice(0, limit);
  }

  async starboardPost(guildId: string, sourceMessageId: string): Promise<StarboardPost | null> {
    return this.posts.get(`${guildId}:${sourceMessageId}`) ?? null;
  }

  async saveStarboardPost(post: StarboardPost): Promise<boolean> {
    const key = `${post.guildId}:${post.sourceMessageId}`;

    if (this.posts.has(key)) {
      return false;
    }

    this.posts.set(key, post);

    return true;
  }

  async updateStars(guildId: string, sourceMessageId: string, stars: number): Promise<void> {
    const post = this.posts.get(`${guildId}:${sourceMessageId}`);

    if (post) {
      this.posts.set(`${guildId}:${sourceMessageId}`, { ...post, stars });
    }
  }

  async removeStarboardPost(guildId: string, sourceMessageId: string): Promise<void> {
    this.posts.delete(`${guildId}:${sourceMessageId}`);
  }

  async createGiveaway(input: NewGiveaway, openLimit: number): Promise<Giveaway | null> {
    const open = [...this.giveaways.values()].filter((entry) => entry.guildId === input.guildId && entry.status === "open").length;

    if (open >= openLimit) {
      return null;
    }

    this.sequence += 1;
    const created: Giveaway = {
      ...input,
      id: `00000000-0000-4000-8000-${String(this.sequence).padStart(12, "0")}`,
      messageId: null,
      status: "open",
      winnerIds: [],
    };

    this.giveaways.set(created.id, created);
    this.entries.set(created.id, new Set());

    return created;
  }

  async setGiveawayMessage(id: string, messageId: string): Promise<void> {
    const giveaway = this.giveaways.get(id);

    if (giveaway) {
      this.giveaways.set(id, { ...giveaway, messageId });
    }
  }

  async giveaway(id: string): Promise<Giveaway | null> {
    return this.giveaways.get(id) ?? null;
  }

  async giveawaysOf(guildId: string, status: GiveawayStatus, limit: number): Promise<readonly Giveaway[]> {
    const sign = status === "open" ? 1 : -1;

    return [...this.giveaways.values()]
      .filter((entry) => entry.guildId === guildId && entry.status === status)
      .sort((a, b) => sign * (a.endsAt.getTime() - b.endsAt.getTime()))
      .slice(0, limit);
  }

  async dueGiveaways(now: Date, limit: number): Promise<readonly Giveaway[]> {
    return [...this.giveaways.values()]
      .filter((entry) => entry.status === "open" && entry.endsAt.getTime() <= now.getTime())
      .slice(0, limit);
  }

  async toggleEntry(giveawayId: string, _guildId: string, memberId: string): Promise<boolean | null> {
    const giveaway = this.giveaways.get(giveawayId);
    const members = this.entries.get(giveawayId);

    if (!giveaway || giveaway.status !== "open" || !members) {
      return null;
    }

    if (members.delete(memberId)) {
      return false;
    }

    members.add(memberId);

    return true;
  }

  async entrants(giveawayId: string): Promise<readonly string[]> {
    return [...(this.entries.get(giveawayId) ?? [])];
  }

  async entryCount(giveawayId: string): Promise<number> {
    return this.entries.get(giveawayId)?.size ?? 0;
  }

  async close(id: string, winnerIds: readonly string[]): Promise<boolean> {
    const giveaway = this.giveaways.get(id);

    if (!giveaway || giveaway.status !== "open") {
      return false;
    }

    this.giveaways.set(id, { ...giveaway, status: "ended", winnerIds });

    return true;
  }

  async cancel(id: string): Promise<boolean> {
    const giveaway = this.giveaways.get(id);

    if (!giveaway || giveaway.status !== "open") {
      return false;
    }

    this.giveaways.set(id, { ...giveaway, status: "cancelled" });

    return true;
  }

  async setWinners(id: string, winnerIds: readonly string[]): Promise<void> {
    const giveaway = this.giveaways.get(id);

    if (giveaway) {
      this.giveaways.set(id, { ...giveaway, winnerIds });
    }
  }

  async purgeGiveaways(before: Date): Promise<number> {
    let removed = 0;

    for (const [id, giveaway] of this.giveaways) {
      if (giveaway.status !== "open" && giveaway.endsAt.getTime() < before.getTime()) {
        this.giveaways.delete(id);
        this.entries.delete(id);
        removed += 1;
      }
    }

    return removed;
  }

  async forgetMember(guildId: string, memberId: string): Promise<void> {
    this.birthdaysByKey.delete(`${guildId}:${memberId}`);

    for (const [id, members] of this.entries) {
      if (this.giveaways.get(id)?.guildId === guildId) {
        members.delete(memberId);
      }
    }
  }
}
