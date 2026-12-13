import { MAX_XP } from "@/domain/community/xp.ts";
import type { CommunityStore } from "@/domain/community/community-store.ts";
import {
  DEFAULT_COMMUNITY_SETTINGS,
  type CommunitySettings,
  type SuggestionRecord,
  type TempVoiceChannel,
} from "@/domain/community/community-types.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les réglages s'y posent directement (le panneau n'y est pas). */
export class MemoryCommunityStore implements CommunityStore {
  readonly configured = new Map<string, CommunitySettings>();
  readonly suggestions: SuggestionRecord[] = [];
  readonly voices = new Map<string, TempVoiceChannel>();
  readonly xp = new Map<string, number>();

  async settings(guildId: string): Promise<CommunitySettings> {
    return this.configured.get(guildId) ?? DEFAULT_COMMUNITY_SETTINGS;
  }

  async setCountingChannel(guildId: string, channelId: string | null): Promise<void> {
    const current = this.configured.get(guildId) ?? DEFAULT_COMMUNITY_SETTINGS;
    this.configured.set(guildId, { ...current, counting: { channelId } });
  }

  async addSuggestion(record: SuggestionRecord): Promise<void> {
    this.suggestions.push(record);
  }

  async lastSuggestionAt(guildId: string, authorId: string): Promise<Date | null> {
    const times = this.suggestions
      .filter((entry) => entry.guildId === guildId && entry.authorId === authorId)
      .map((entry) => entry.createdAt.getTime());

    return times.length > 0 ? new Date(Math.max(...times)) : null;
  }

  async suggestionByMessage(messageId: string): Promise<SuggestionRecord | null> {
    return this.suggestions.find((entry) => entry.messageId === messageId) ?? null;
  }

  async purgeSuggestions(before: Date): Promise<number> {
    const kept = this.suggestions.filter((entry) => entry.createdAt >= before);
    const removed = this.suggestions.length - kept.length;
    this.suggestions.splice(0, this.suggestions.length, ...kept);

    return removed;
  }

  async forgetSuggestions(guildId: string, authorId: string): Promise<void> {
    const kept = this.suggestions.filter((entry) => !(entry.guildId === guildId && entry.authorId === authorId));
    this.suggestions.splice(0, this.suggestions.length, ...kept);
  }

  async addTempVoice(channel: TempVoiceChannel): Promise<void> {
    this.voices.set(channel.channelId, channel);
  }

  async tempVoice(channelId: string): Promise<TempVoiceChannel | null> {
    return this.voices.get(channelId) ?? null;
  }

  async tempVoiceOwnedBy(guildId: string, ownerId: string): Promise<TempVoiceChannel | null> {
    return [...this.voices.values()].find((entry) => entry.guildId === guildId && entry.ownerId === ownerId) ?? null;
  }

  async removeTempVoice(channelId: string): Promise<boolean> {
    return this.voices.delete(channelId);
  }

  async allTempVoice(): Promise<readonly TempVoiceChannel[]> {
    return [...this.voices.values()];
  }

  async addXp(guildId: string, memberId: string, amount: number): Promise<number> {
    const total = Math.min((this.xp.get(`${guildId}:${memberId}`) ?? 0) + amount, MAX_XP);
    this.xp.set(`${guildId}:${memberId}`, total);

    return total;
  }

  async xpOf(guildId: string, memberId: string): Promise<Readonly<{ xp: number; rank: number }> | null> {
    const xp = this.xp.get(`${guildId}:${memberId}`);

    if (!xp) {
      return null;
    }

    const better = [...this.xp].filter(([key, value]) => key.startsWith(`${guildId}:`) && value > xp).length;

    return { xp, rank: better + 1 };
  }

  async forgetXp(guildId: string, memberId: string): Promise<void> {
    this.xp.delete(`${guildId}:${memberId}`);
  }
}
