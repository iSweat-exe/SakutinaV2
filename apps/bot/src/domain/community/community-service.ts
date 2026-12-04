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
  private readonly cache = new Map<string, Readonly<{ settings: CommunitySettings; expiresAt: number }>>();

  constructor(
    private readonly store: CommunityStore,
    private readonly now: () => number = Date.now,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async settings(guildId: string): Promise<CommunitySettings> {
    const cached = this.cache.get(guildId);

    if (cached && cached.expiresAt > this.now()) {
      return cached.settings;
    }

    const settings = await this.store.settings(guildId);
    this.cache.set(guildId, { settings, expiresAt: this.now() + COMMUNITY_SETTINGS_TTL_MS });

    return settings;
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

  /** `/me forget` : ce que le bot garde des suggestions de ce membre sur ce serveur. */
  forget(guildId: string, memberId: string): Promise<void> {
    return this.store.forgetSuggestions(guildId, memberId);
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
