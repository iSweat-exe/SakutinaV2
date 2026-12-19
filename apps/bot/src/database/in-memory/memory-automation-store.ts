import type { AutomationStore } from "@/domain/automation/automation-store.ts";
import type { Automation, PendingRun } from "@/domain/automation/automation-types.ts";

/** Stockage de développement et de test : perdu au redémarrage. Les automatisations s'y posent directement (le panneau n'y est pas). */
export class MemoryAutomationStore implements AutomationStore {
  readonly automations: Array<Automation & { enabled: boolean; nextRunAt: Date | null; scheduleMinutes: number | null }> = [];
  readonly runs: PendingRun[] = [];
  readonly stats = new Map<string, { runs: number; at: Date }>();

  async enabledFor(guildId: string, kind: string): Promise<readonly Automation[]> {
    return this.automations.filter((a) => a.enabled && a.guildId === guildId && a.graph.trigger.kind === kind);
  }

  async enabledById(ids: readonly string[]): Promise<readonly Automation[]> {
    return this.automations.filter((a) => a.enabled && ids.includes(a.id));
  }

  async claimDueSchedules(now: Date, limit: number): Promise<readonly Automation[]> {
    const due = this.automations
      .filter((a) => a.enabled && a.scheduleMinutes !== null && a.nextRunAt !== null && a.nextRunAt <= now)
      .sort((a, b) => a.nextRunAt!.getTime() - b.nextRunAt!.getTime())
      .slice(0, limit);

    for (const automation of due) {
      automation.nextRunAt = new Date(now.getTime() + automation.scheduleMinutes! * 60_000);
    }

    return due;
  }

  async addRun(run: PendingRun, cap: number): Promise<boolean> {
    if (this.runs.filter((r) => r.guildId === run.guildId).length >= cap) {
      return false;
    }

    this.runs.push(run);

    return true;
  }

  async claimDueRuns(now: Date, limit: number): Promise<readonly PendingRun[]> {
    const due = this.runs
      .filter((run) => run.runAt <= now)
      .sort((a, b) => a.runAt.getTime() - b.runAt.getTime())
      .slice(0, limit);

    for (const run of due) {
      this.runs.splice(this.runs.indexOf(run), 1);
    }

    return due;
  }

  async addStats(entries: readonly Readonly<{ id: string; runs: number; at: Date }>[]): Promise<void> {
    for (const entry of entries) {
      this.stats.set(entry.id, { runs: (this.stats.get(entry.id)?.runs ?? 0) + entry.runs, at: entry.at });
    }
  }

  async forgetMember(guildId: string, memberId: string): Promise<number> {
    return this.removeRuns((run) => run.guildId === guildId && run.memberId === memberId);
  }

  async purgeRuns(before: Date): Promise<number> {
    return this.removeRuns((run) => run.runAt < before);
  }

  private removeRuns(matches: (run: PendingRun) => boolean): number {
    const kept = this.runs.filter((run) => !matches(run));
    const removed = this.runs.length - kept.length;

    this.runs.splice(0, this.runs.length, ...kept);

    return removed;
  }
}
