import { TtlCache } from "@/shared/ttl-cache.ts";
import { CommunityError } from "@/domain/community/community-error.ts";
import type { CommunityStore } from "@/domain/community/community-store.ts";
import {
  SUGGESTION_COOLDOWN_MS,
  SUGGESTION_RETENTION_DAYS,
  type CommunitySettings,
  type SuggestionRecord,
  type SuggestionSettings,
  type TempVoiceChannel,
} from "@/domain/community/community-types.ts";

/** Les réglages se lisent à chaque message ou changement vocal : un court cache, court pour suivre le panneau. */
export const COMMUNITY_SETTINGS_TTL_MS = 10_000;

/** Suggestions, vocaux temporaires et journal de messages : leurs réglages (écrits par le panneau) et leur suivi. */
export class CommunityService {
  private readonly cache: TtlCache<CommunitySettings>;

  constructor(
    private readonly store: CommunityStore,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {
    this.cache = new TtlCache(COMMUNITY_SETTINGS_TTL_MS, now);
  }

  async settings(guildId: string): Promise<CommunitySettings> {
    return this.cache.peek(guildId) ?? this.cache.get(guildId, () => this.store.settings(guildId));
  }

  /** `/counting` : choisit le salon du compteur (`null` l'éteint). Le cache est vidé pour que le changement soit immédiat. */
  async setCountingChannel(guildId: string, channelId: string | null): Promise<void> {
    await this.store.setCountingChannel(guildId, channelId);
    this.cache.delete(guildId);
  }

  /** Les suggestions sont-elles ouvertes, et ce membre peut-il en envoyer une maintenant ? Sinon `CommunityError`. */
  async assertCanSuggest(guildId: string, authorId: string): Promise<SuggestionSettings & { channelId: string }> {
    const { suggestions } = await this.settings(guildId);

    if (!suggestions.enabled || !suggestions.channelId) {
      throw new CommunityError("suggestions_off");
    }

    const last = await this.store.lastSuggestionAt(guildId, authorId);

    if (last) {
      const wait = last.getTime() + SUGGESTION_COOLDOWN_MS - this.now();

      if (wait > 0) {
        throw new CommunityError("cooldown", wait);
      }
    }

    return { enabled: true, channelId: suggestions.channelId };
  }

  async recordSuggestion(guildId: string, authorId: string, channelId: string, messageId: string): Promise<SuggestionRecord> {
    const record: SuggestionRecord = { id: this.newId(), guildId, authorId, channelId, messageId, createdAt: new Date(this.now()) };
    await this.store.addSuggestion(record);

    return record;
  }

  suggestionByMessage(messageId: string): Promise<SuggestionRecord | null> {
    return this.store.suggestionByMessage(messageId);
  }

  /** Purge de rétention : les suggestions de plus de 30 jours. */
  purgeSuggestions(now: Date): Promise<number> {
    return this.store.purgeSuggestions(new Date(now.getTime() - SUGGESTION_RETENTION_DAYS * 24 * 60 * 60_000));
  }

  /** `/me forget` : ce que le bot garde de ce membre sur ce serveur (suggestions envoyées, XP). */
  async forget(guildId: string, memberId: string): Promise<void> {
    await this.store.forgetSuggestions(guildId, memberId);
    await this.store.forgetXp(guildId, memberId);
  }

  /** Ajoute de l'XP à un membre (gain d'événement) et renvoie son total. */
  addXp(guildId: string, memberId: string, amount: number): Promise<number> {
    return this.store.addXp(guildId, memberId, amount);
  }

  /** L'XP d'un membre et son rang ; `null` s'il n'en a pas. */
  xp(guildId: string, memberId: string): Promise<Readonly<{ xp: number; rank: number }> | null> {
    return this.store.xpOf(guildId, memberId);
  }

  registerTempVoice(guildId: string, channelId: string, ownerId: string): Promise<void> {
    return this.store.addTempVoice({ channelId, guildId, ownerId, createdAt: new Date(this.now()) });
  }

  tempVoice(channelId: string): Promise<TempVoiceChannel | null> {
    return this.store.tempVoice(channelId);
  }

  tempVoiceOwnedBy(guildId: string, ownerId: string): Promise<TempVoiceChannel | null> {
    return this.store.tempVoiceOwnedBy(guildId, ownerId);
  }

  releaseTempVoice(channelId: string): Promise<boolean> {
    return this.store.removeTempVoice(channelId);
  }

  allTempVoice(): Promise<readonly TempVoiceChannel[]> {
    return this.store.allTempVoice();
  }
}
