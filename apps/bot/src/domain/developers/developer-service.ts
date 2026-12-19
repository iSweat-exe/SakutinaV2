import { logger } from "@/shared/logger.ts";
import type { DeveloperEntry, DeveloperProfile, DeveloperStore } from "./developer-store.ts";

/**
 * Qui est développeur du bot. Deux sources, aucune autre : l'équipe (ou le propriétaire) de l'application Discord, que seul
 * le portail développeur peut modifier, et `DEVELOPER_IDS`, qui s'y ajoute. Ni un rôle de serveur, ni un pseudo, ni une
 * commande ne peut en faire un développeur.
 *
 * Échoue du côté fermé : tant que Discord n'a pas répondu, seuls les identifiants de `DEVELOPER_IDS` comptent ; si un
 * rafraîchissement échoue, la dernière liste connue est gardée (et la base n'est pas touchée), jamais une liste vide.
 */
export class DeveloperService {
  private applicationIds: ReadonlySet<string> = new Set();
  private readonly envIds: ReadonlySet<string>;
  /** Bounded by the size of the team; kept across refreshes so a failed lookup never blanks a name. */
  private readonly profiles = new Map<string, DeveloperProfile>();

  constructor(
    private readonly store: DeveloperStore,
    envIds: readonly string[],
  ) {
    this.envIds = new Set(envIds);
  }

  isDeveloper(userId: string): boolean {
    return this.applicationIds.has(userId) || this.envIds.has(userId);
  }

  /** Tous les développeurs ; l'application Discord prime quand un identifiant figure dans les deux sources. */
  list(): readonly DeveloperEntry[] {
    const entries = new Map<string, DeveloperEntry>();

    for (const discordId of this.envIds) {
      entries.set(discordId, this.entry(discordId, "env"));
    }
    for (const discordId of this.applicationIds) {
      entries.set(discordId, this.entry(discordId, "application"));
    }

    return [...entries.values()];
  }

  private entry(discordId: string, source: DeveloperEntry["source"]): DeveloperEntry {
    const profile = this.profiles.get(discordId);

    return profile ? { discordId, source, profile } : { discordId, source };
  }

  /**
   * Relit l'équipe de l'application et recopie le résultat en base, avec le nom et la photo de chacun si `fetchProfiles` les
   * donne. Ne lève jamais : un échec est journalisé.
   */
  async refresh(
    fetchApplicationIds: () => Promise<readonly string[]>,
    now: Date = new Date(),
    fetchProfiles?: (ids: readonly string[]) => Promise<ReadonlyMap<string, DeveloperProfile>>,
  ): Promise<void> {
    try {
      this.applicationIds = new Set(await fetchApplicationIds());
    } catch (error) {
      logger.warn("Could not read the Discord application team: keeping the last known developers", {
        error: error instanceof Error ? error.message : String(error),
        developers: this.list().length,
      });

      return;
    }

    if (fetchProfiles) {
      try {
        for (const [id, profile] of await fetchProfiles(this.list().map((entry) => entry.discordId))) {
          this.profiles.set(id, profile);
        }
      } catch (error) {
        logger.warn("Could not read the developers' Discord profiles", { error: error instanceof Error ? error.message : String(error) });
      }
    }

    const entries = this.list();

    try {
      await this.store.replace(entries, now);
    } catch (error) {
      logger.error("Could not save the developers", { error: error instanceof Error ? error.message : String(error) });

      return;
    }

    logger.info("Developers synced", {
      application: entries.filter((entry) => entry.source === "application").length,
      env: entries.filter((entry) => entry.source === "env").length,
    });

    if (entries.length === 0) {
      logger.warn("No developer found: the panel's /dev page is closed to everyone");
    }
  }
}
