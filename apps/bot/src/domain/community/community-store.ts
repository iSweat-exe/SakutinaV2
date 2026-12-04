import type { CommunitySettings, SuggestionRecord, TempVoiceChannel } from "@/domain/community/community-types.ts";

/** Persistance de la communauté. Les réglages s'écrivent depuis le panneau ; le bot les lit et tient le reste. */
export interface CommunityStore {
  settings(guildId: string): Promise<CommunitySettings>;

  addSuggestion(record: SuggestionRecord): Promise<void>;

  /** La dernière suggestion de ce membre sur ce serveur (pour le délai entre deux envois). */
  lastSuggestionAt(guildId: string, authorId: string): Promise<Date | null>;

  suggestionByMessage(messageId: string): Promise<SuggestionRecord | null>;

  /** Efface les suggestions d'avant `before` ; renvoie leur nombre. */
  purgeSuggestions(before: Date): Promise<number>;

  /** `/me forget` : les suggestions de ce membre sur ce serveur. */
  forgetSuggestions(guildId: string, authorId: string): Promise<void>;

  addTempVoice(channel: TempVoiceChannel): Promise<void>;

  tempVoice(channelId: string): Promise<TempVoiceChannel | null>;

  /** Le vocal temporaire que ce membre possède déjà sur ce serveur, s'il en a un. */
  tempVoiceOwnedBy(guildId: string, ownerId: string): Promise<TempVoiceChannel | null>;

  /** Oublie ce salon ; `false` s'il n'était pas suivi. */
  removeTempVoice(channelId: string): Promise<boolean>;

  /** Tous les vocaux temporaires suivis (balayage au démarrage). */
  allTempVoice(): Promise<readonly TempVoiceChannel[]>;
}
