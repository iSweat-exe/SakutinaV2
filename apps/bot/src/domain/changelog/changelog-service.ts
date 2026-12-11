import type { ChangelogStore } from "@/domain/changelog/changelog-store.ts";
import { CHANGELOG, compareVersions, entriesUpTo, type ChangelogEntry } from "@/domain/changelog/entries.ts";
import { logger } from "@/shared/logger.ts";

/** Au plus ce nombre de versions manquées sont annoncées d'un coup quand un serveur reprend l'annonce : pas de rafale. */
export const MAX_CATCH_UP = 3;

/** Ce que l'envoi renvoie : `true`/`false` (publié ou non), ou où le message a été publié pour qu'on puisse le retirer plus tard. */
export type SendResult = boolean | Readonly<{ channelId: string; messageId: string }>;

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
   * Seule la dernière annonce reste affichée : les messages des versions précédentes sont supprimés. Un message déjà parti
   * (supprimé à la main, salon disparu) n'est pas une erreur ; un message qu'on n'a pas pu retirer sera repris au prochain tour.
   */
  private async retireOlder(
    guildId: string,
    keepVersion: string,
    remove?: (guildId: string, channelId: string, messageId: string) => Promise<void>,
  ): Promise<void> {
    if (!remove) {
      return;
    }

    for (const stale of await this.store.staleMessages(guildId, keepVersion)) {
      try {
        await remove(guildId, stale.channelId, stale.messageId);
        await this.store.forgetMessage(guildId, stale.version);
      } catch (error) {
        logger.warn("Could not remove the previous changelog message", {
          guildId,
          version: stale.version,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * Passe sur tous les serveurs qui ont ouvert l'annonce. `send` publie une entrée dans le salon et renvoie `false` si
   * elle n'a pas pu l'être (salon supprimé, permission manquante).
   */
  async publish(
    send: (guildId: string, channelId: string, entry: ChangelogEntry) => Promise<SendResult>,
    now: Date = new Date(),
    remove?: (guildId: string, channelId: string, messageId: string) => Promise<void>,
  ): Promise<number> {
    let sent = 0;

    for (const { guildId, channelId } of await this.store.enabledGuilds()) {
      try {
        for (const entry of await this.pending(guildId)) {
          if (!(await this.store.claim(guildId, entry.version, now))) {
            continue;
          }

          const result = await send(guildId, channelId, entry).catch(() => false);

          if (result) {
            sent += 1;

            if (typeof result === "object") {
              await this.store.rememberMessage(guildId, entry.version, result.channelId, result.messageId);
              await this.retireOlder(guildId, entry.version, remove);
            }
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
