import type { BugReport, BugStore } from "@/domain/bugs/bug-store.ts";

type Row = BugReport & { status: "open" | "resolved"; resolvedAt: Date | null };

/** Rapports de bug de développement et de test : perdus au redémarrage. */
export class MemoryBugStore implements BugStore {
  readonly rows: Row[] = [];

  async insertWithinLimit(report: BugReport, since: Date, max: number): Promise<boolean> {
    const recent = this.rows.filter((row) => row.userId === report.userId && row.createdAt >= since).length;

    if (recent >= max) {
      return false;
    }

    this.rows.push({ ...report, status: "open", resolvedAt: null });

    return true;
  }

  async forget(userId: string): Promise<number> {
    const before = this.rows.length;
    const kept = this.rows.filter((row) => row.userId !== userId);

    this.rows.splice(0, this.rows.length, ...kept);

    return before - kept.length;
  }

  async purgeResolved(before: Date): Promise<number> {
    const total = this.rows.length;
    const kept = this.rows.filter((row) => !(row.status === "resolved" && row.resolvedAt !== null && row.resolvedAt < before));

    this.rows.splice(0, this.rows.length, ...kept);

    return total - kept.length;
  }
}
