import type { AutomodFilter, AutomodStore, CheckedCount, Offence } from "@/domain/moderation/automod-store.ts";

/** Stockage de développement et de test : perdu au redémarrage. */
export class MemoryAutomodStore implements AutomodStore {
  readonly filters: AutomodFilter[] = [];
  readonly offences: Offence[] = [];
  readonly checked = new Map<string, number>();

  async listFilters(guildId: string): Promise<readonly AutomodFilter[]> {
    return this.filters.filter((filter) => filter.guildId === guildId);
  }

  async setFilterError(guildId: string, filterId: number, error: string | null): Promise<void> {
    const index = this.filters.findIndex((filter) => filter.guildId === guildId && filter.id === filterId);
    const filter = this.filters[index];

    if (filter) this.filters[index] = { ...filter, error };
  }

  async addOffence(offence: Offence): Promise<void> {
    this.offences.push(offence);
  }

  async countLadderOffences(guildId: string, memberId: string, since: Date): Promise<number> {
    return this.offences.filter(
      (offence) => offence.guildId === guildId && offence.memberId === memberId && offence.ladder && offence.createdAt > since,
    ).length;
  }

  async addChecked(counts: readonly CheckedCount[]): Promise<void> {
    for (const { guildId, day, count } of counts) {
      const key = `${guildId}|${day}`;
      this.checked.set(key, (this.checked.get(key) ?? 0) + count);
    }
  }

  async purgeBefore(before: Date): Promise<number> {
    let removed = 0;

    for (let index = this.offences.length - 1; index >= 0; index -= 1) {
      if (this.offences[index]!.createdAt < before) {
        this.offences.splice(index, 1);
        removed += 1;
      }
    }

    for (const key of [...this.checked.keys()]) {
      if (key.slice(key.indexOf("|") + 1) < before.toISOString().slice(0, 10)) {
        this.checked.delete(key);
        removed += 1;
      }
    }

    return removed;
  }

  async forgetMember(guildId: string, memberId: string): Promise<void> {
    for (let index = this.offences.length - 1; index >= 0; index -= 1) {
      const offence = this.offences[index]!;

      if (offence.guildId === guildId && offence.memberId === memberId) this.offences.splice(index, 1);
    }
  }
}
