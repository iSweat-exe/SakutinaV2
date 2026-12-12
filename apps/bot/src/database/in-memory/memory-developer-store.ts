import type { DeveloperEntry, DeveloperStore } from "@/domain/developers/developer-store.ts";

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryDeveloperStore implements DeveloperStore {
  entries: readonly DeveloperEntry[] = [];

  async replace(entries: readonly DeveloperEntry[]): Promise<void> {
    this.entries = [...entries];
  }
}
