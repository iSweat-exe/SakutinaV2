import type { ChangelogStore } from "@/domain/changelog/changelog-store.ts";
import type { ChangelogEntry } from "@/domain/changelog/entries.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les réglages s'y posent directement (le panneau n'y est pas). */
export class MemoryChangelogStore implements ChangelogStore {
  readonly enabled = new Map<string, string>();
  readonly postedVersions = new Map<string, Set<string>>();
  readonly entries: ChangelogEntry[] = [];

  async enabledGuilds(): Promise<ReadonlyArray<Readonly<{ guildId: string; channelId: string }>>> {
    return [...this.enabled].map(([guildId, channelId]) => ({ guildId, channelId }));
  }

  async posted(guildId: string): Promise<ReadonlySet<string>> {
    return new Set(this.postedVersions.get(guildId) ?? []);
  }

  async claim(guildId: string, version: string): Promise<boolean> {
    const set = this.postedVersions.get(guildId) ?? new Set<string>();

    if (set.has(version)) {
      return false;
    }

    set.add(version);
    this.postedVersions.set(guildId, set);

    return true;
  }

  async release(guildId: string, version: string): Promise<void> {
    this.postedVersions.get(guildId)?.delete(version);
  }

  readonly messages = new Map<string, { guildId: string; version: string; channelId: string; messageId: string }>();

  async rememberMessage(guildId: string, version: string, channelId: string, messageId: string): Promise<void> {
    this.messages.set(`${guildId}:${version}`, { guildId, version, channelId, messageId });
  }

  async staleMessages(
    guildId: string,
    keepVersion: string,
  ): Promise<ReadonlyArray<Readonly<{ version: string; channelId: string; messageId: string }>>> {
    return [...this.messages.values()].filter((row) => row.guildId === guildId && row.version !== keepVersion);
  }

  async forgetMessage(guildId: string, version: string): Promise<void> {
    this.messages.delete(`${guildId}:${version}`);
  }

  async syncEntries(entries: readonly ChangelogEntry[]): Promise<void> {
    this.entries.splice(0, this.entries.length, ...entries);
  }
}
