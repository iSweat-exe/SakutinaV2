import { and, eq, lt, sql } from "drizzle-orm";

import type { Database } from "@/database/postgres/connection.ts";
import { bugReport } from "@/database/postgres/schema/index.ts";
import type { BugReport, BugStore } from "@/domain/bugs/bug-store.ts";

/** Rapports de bug sur PostgreSQL. Le panneau les lit (`panel_dev_bugs`) et change leur statut (`panel_dev_set_bug_status`). */
export class PostgresBugStore implements BugStore {
  constructor(private readonly db: Database) {}

  async insertWithinLimit(report: BugReport, since: Date, max: number): Promise<boolean> {
    // Le verrou consultatif sérialise les envois d'une même personne : le compte et l'insertion ne sont jamais séparés par un envoi concurrent.
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`bug:${report.userId}`}))`);

      const [recent] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(bugReport)
        .where(and(eq(bugReport.userId, report.userId), sql`${bugReport.createdAt} >= ${since}`));

      if ((recent?.count ?? 0) >= max) {
        return false;
      }

      await tx.insert(bugReport).values({
        id: report.id,
        guildId: report.guildId,
        userId: report.userId,
        area: report.area,
        title: report.title,
        description: report.description,
        steps: report.steps,
        appVersion: report.appVersion,
        createdAt: report.createdAt,
      });

      return true;
    });
  }

  async forget(userId: string): Promise<number> {
    const deleted = await this.db.delete(bugReport).where(eq(bugReport.userId, userId)).returning({ id: bugReport.id });

    return deleted.length;
  }

  async purgeResolved(before: Date): Promise<number> {
    const deleted = await this.db
      .delete(bugReport)
      .where(and(eq(bugReport.status, "resolved"), lt(bugReport.resolvedAt, before)))
      .returning({ id: bugReport.id });

    return deleted.length;
  }
}
