import type { ChangelogStore } from "@/domain/changelog/changelog-store.ts";
import { CHANGELOG, compareVersions, entriesUpTo, type ChangelogEntry } from "@/domain/changelog/entries.ts";
import { logger } from "@/shared/logger.ts";

/** Au plus ce nombre de versions manquées sont annoncées d'un coup quand un serveur reprend l'annonce : pas de rafale. */
export const MAX_CATCH_UP = 3;

/**
 * Annonce les nouveautés. Un serveur qui vient d'ouvrir l'annonce ne reçoit que la version courante ; ensuite, chaque
 * version manquante, une seule fois (réservation atomique avant l'envoi). Une erreur d'envoi rend la réservation : le
 * prochain passage réessaie.
 */
export class ChangelogService {
  constructor(
    private readonly store: ChangelogStore,
    private readonly currentVersion: string,
    private readonly entries: readonly ChangelogEntry[] = CHANGELOG,
  ) {}

  /** Recopie le journal en base pour que le panneau le lise. À appeler au démarrage. */
  sync(): Promise<void> {
    return this.store.syncEntries(this.entries);
  }

  /** Les versions à annoncer à ce serveur maintenant, de la plus ancienne à la plus récente. */
  async pending(guildId: string): Promise<readonly ChangelogEntry[]> {
    const released = entriesUpTo(this.currentVersion, this.entries);
    const posted = await this.store.posted(guildId);

    if (posted.size === 0) {
      return released.slice(-1);
    }

    return released
      .filter((entry) => !posted.has(entry.version) && compareVersions(entry.version, [...posted].sort(compareVersions).at(-1)!) > 0)
      .slice(-MAX_CATCH_UP);
  }

  /**
   * Passe sur tous les serveurs qui ont ouvert l'annonce. `send` publie une entrée dans le salon et renvoie `false` si
   * elle n'a pas pu l'être (salon supprimé, permission manquante).
   */
  async publish(
    send: (guildId: string, channelId: string, entry: ChangelogEntry) => Promise<boolean>,
    now: Date = new Date(),
  ): Promise<number> {
    let sent = 0;

    for (const { guildId, channelId } of await this.store.enabledGuilds()) {
      try {
        for (const entry of await this.pending(guildId)) {
          if (!(await this.store.claim(guildId, entry.version, now))) {
            continue;
          }

          if (await send(guildId, channelId, entry).catch(() => false)) {
            sent += 1;
          } else {
            await this.store.release(guildId, entry.version);
            // Plus ancien d'abord : s'il échoue, les suivants attendent pour garder l'ordre.
            break;
          }
        }
      } catch (error) {
        logger.warn("Changelog publish failed", { guildId, error: error instanceof Error ? error.message : String(error) });
      }
    }

    return sent;
  }
}
