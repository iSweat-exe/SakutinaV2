import { MAX_XP } from "@/domain/community/xp.ts";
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

  async forget(guildId: string, memberId: string): Promise<void> {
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
