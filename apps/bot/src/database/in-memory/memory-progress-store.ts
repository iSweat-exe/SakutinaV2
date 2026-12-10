import { MAX_XP } from "@/domain/community/xp.ts";
import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { ProgressStore } from "@/domain/progress/progress-store.ts";
import { DEFAULT_PROGRESS_SETTINGS, type ProgressEventInput, type ProgressSettings, type XpSource } from "@/domain/progress/progress-types.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les réglages s'y posent directement (le panneau n'y est pas). */
export class MemoryProgressStore implements ProgressStore {
  readonly configured = new Map<string, ProgressSettings>();
  /** L'XP par `serveur:membre` : partagée avec `MemoryCommunityStore.xp`, comme `member_xp` l'est en base. */
  constructor(readonly xp: Map<string, number> = new Map<string, number>()) {}

  readonly rewarded = new Map<string, number>();
  readonly hourly: Array<Readonly<{ guildId: string; memberId: string; hour: number; source: XpSource; xp: number }>> = [];
  readonly budgets = new Map<string, { budget: number; paid: number }>();
  readonly events: ProgressEventInput[] = [];
  readonly stats = new Map<string, Record<string, number>>();
  readonly unlocks = new Map<string, Map<string, Date>>();
  readonly catalog: CatalogEntry[] = [];
  readonly members = new Map<string, number>();
  readonly announce = new Map<string, string>();

  async settings(guildId: string): Promise<ProgressSettings> {
    return this.configured.get(guildId) ?? DEFAULT_PROGRESS_SETTINGS;
  }

  async gainXp(guildId: string, memberId: string, amount: number, source: XpSource, at: Date): Promise<number> {
    const key = `${guildId}:${memberId}`;
    const total = Math.min((this.xp.get(key) ?? 0) + amount, MAX_XP);
    this.xp.set(key, total);
    this.hourly.push({ guildId, memberId, hour: Math.floor(at.getTime() / 3_600_000) * 3_600_000, source, xp: amount });

    return total;
  }

  async claimLevels(guildId: string, memberId: string, level: number): Promise<number> {
    const key = `${guildId}:${memberId}`;
    const rewarded = this.rewarded.get(key) ?? 0;

    if (rewarded >= level) {
      return level;
    }

    this.rewarded.set(key, level);

    return rewarded;
  }

  async claimBudget(guildId: string, day: string, wanted: number, budgetIfNew: number): Promise<number> {
    const key = `${guildId}:${day}`;
    const row = this.budgets.get(key) ?? { budget: budgetIfNew, paid: 0 };
    const granted = Math.max(0, Math.min(wanted, row.budget - row.paid));
    this.budgets.set(key, { budget: row.budget, paid: row.paid + granted });

    return granted;
  }

  async record(event: ProgressEventInput): Promise<void> {
    this.events.push(event);
  }

  async addStats(guildId: string, memberId: string, adds: Readonly<Record<string, number>>, bests: Readonly<Record<string, number>>): Promise<Readonly<Record<string, number>>> {
    const key = `${guildId}:${memberId}`;
    const stats = { ...(this.stats.get(key) ?? {}) };

    for (const [metric, delta] of Object.entries(adds)) {
      stats[metric] = (stats[metric] ?? 0) + delta;
    }

    for (const [metric, value] of Object.entries(bests)) {
      stats[metric] = Math.max(stats[metric] ?? 0, value);
    }

    this.stats.set(key, stats);

    return stats;
  }

  async statsOf(guildId: string, memberId: string): Promise<Readonly<Record<string, number>>> {
    return this.stats.get(`${guildId}:${memberId}`) ?? {};
  }

  async unlock(guildId: string, memberId: string, achievementId: string, at: Date): Promise<boolean> {
    const key = `${guildId}:${memberId}`;
    const mine = this.unlocks.get(key) ?? new Map<string, Date>();

    if (mine.has(achievementId)) {
      return false;
    }

    mine.set(achievementId, at);
    this.unlocks.set(key, mine);

    return true;
  }

  async unlocksOf(guildId: string, memberId: string): Promise<ReadonlyMap<string, Date>> {
    return this.unlocks.get(`${guildId}:${memberId}`) ?? new Map();
  }

  async unlockCounts(guildId: string): Promise<Readonly<{ members: number; counts: ReadonlyMap<string, number> }>> {
    const counts = new Map<string, number>();

    for (const [key, mine] of this.unlocks) {
      if (key.startsWith(`${guildId}:`)) {
        for (const id of mine.keys()) {
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
    }

    return { members: this.members.get(guildId) ?? 0, counts };
  }

  async syncCatalog(entries: readonly CatalogEntry[]): Promise<void> {
    this.catalog.splice(0, this.catalog.length, ...entries);
  }

  async announceChannel(guildId: string): Promise<string | null> {
    return this.announce.get(guildId) ?? null;
  }

  async forget(guildId: string, memberId: string): Promise<void> {
    this.stats.delete(`${guildId}:${memberId}`);
    this.unlocks.delete(`${guildId}:${memberId}`);
    this.xp.delete(`${guildId}:${memberId}`);
    this.rewarded.delete(`${guildId}:${memberId}`);
    this.hourly.splice(0, this.hourly.length, ...this.hourly.filter((row) => !(row.guildId === guildId && row.memberId === memberId)));
    this.events.splice(0, this.events.length, ...this.events.filter((event) => !(event.guildId === guildId && event.memberId === memberId)));
  }

  async purgeExpired(before: Date): Promise<number> {
    const kept = this.hourly.filter((row) => row.hour >= before.getTime());
    const removed = this.hourly.length - kept.length;
    this.hourly.splice(0, this.hourly.length, ...kept);

    return removed;
  }
}
