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

  /** Retient où une version a été publiée, pour pouvoir retirer ce message quand la suivante arrive. */
  rememberMessage(guildId: string, version: string, channelId: string, messageId: string): Promise<void>;

  /** Les messages encore publiés des autres versions de ce serveur (ceux à retirer), avec leur version. */
  staleMessages(
    guildId: string,
    keepVersion: string,
  ): Promise<ReadonlyArray<Readonly<{ version: string; channelId: string; messageId: string }>>>;

  /** Oublie le message d'une version (il vient d'être retiré, ou n'existe plus). */
  forgetMessage(guildId: string, version: string): Promise<void>;

  /** Rend la réservation (l'envoi a échoué) pour qu'un prochain passage réessaie. */
  release(guildId: string, version: string): Promise<void>;

  /** Écrit les entrées du journal (le panneau les lit) : ajoute ou met à jour chacune, retire celles qui n'existent plus. */
  syncEntries(entries: readonly ChangelogEntry[]): Promise<void>;
}
