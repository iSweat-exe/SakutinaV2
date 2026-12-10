import type { ChangelogEntry } from "@/domain/changelog/entries.ts";

/** Réglages du journal d'un serveur : réglés depuis le panneau, lus par le bot. */
export type ChangelogSettings = Readonly<{ enabled: boolean; channelId: string | null }>;

export const DEFAULT_CHANGELOG_SETTINGS: ChangelogSettings = { enabled: false, channelId: null };

/** Persistance du journal des nouveautés. */
export interface ChangelogStore {
  /** Les serveurs qui ont ouvert l'annonce des nouveautés, avec leur salon. */
  enabledGuilds(): Promise<ReadonlyArray<Readonly<{ guildId: string; channelId: string }>>>;

  /** Les versions déjà annoncées sur ce serveur. */
  posted(guildId: string): Promise<ReadonlySet<string>>;

  /**
   * Réserve l'annonce d'une version pour ce serveur : `true` pour le seul appel qui l'obtient (atomique). C'est ce qui
   * empêche d'annoncer deux fois la même version, même si deux processus tournent ensemble.
   */
  claim(guildId: string, version: string, at: Date): Promise<boolean>;

  /** Rend la réservation (l'envoi a échoué) pour qu'un prochain passage réessaie. */
  release(guildId: string, version: string): Promise<void>;

  /** Écrit les entrées du journal (le panneau les lit) : ajoute ou met à jour chacune, retire celles qui n'existent plus. */
  syncEntries(entries: readonly ChangelogEntry[]): Promise<void>;
}
