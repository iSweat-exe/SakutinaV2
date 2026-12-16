import { BUG_AREAS, type BugArea, type BugReport, type BugStore } from "@/domain/bugs/bug-store.ts";

/** Au plus ce nombre de rapports par personne et par heure : le formulaire ne sert pas à inonder l'équipe. */
export const BUG_RATE_MAX = 3;
export const BUG_RATE_WINDOW_MS = 60 * 60_000;
export const BUG_TITLE_MAX = 100;
export const BUG_DESCRIPTION_MAX = 1_500;
export const BUG_STEPS_MAX = 1_000;
/** Un rapport résolu est gardé 90 jours, puis effacé. */
export const BUG_RESOLVED_RETENTION_MS = 90 * 24 * 3_600_000;

export type BugInput = Readonly<{
  guildId: string;
  userId: string;
  area: string;
  title: string;
  description: string;
  steps: string | null;
}>;

export type BugSubmitResult = Readonly<{ ok: true; id: string }> | Readonly<{ ok: false; reason: "invalid" | "rate_limited" }>;

/** Rapports de bug des utilisateurs, lus par l'équipe du bot dans la page /dev du panneau. */
export class BugService {
  constructor(
    private readonly store: BugStore,
    private readonly appVersion: string,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async submit(input: BugInput): Promise<BugSubmitResult> {
    const title = input.title.trim();
    const description = input.description.trim();
    const steps = input.steps?.trim() || null;

    if (!title || !description || title.length > BUG_TITLE_MAX || description.length > BUG_DESCRIPTION_MAX) {
      return { ok: false, reason: "invalid" };
    }

    if (steps !== null && steps.length > BUG_STEPS_MAX) {
      return { ok: false, reason: "invalid" };
    }

    const now = this.clock();
    const report: BugReport = {
      id: crypto.randomUUID(),
      guildId: input.guildId,
      userId: input.userId,
      area: (BUG_AREAS as readonly string[]).includes(input.area) ? (input.area as BugArea) : "other",
      title,
      description,
      steps,
      appVersion: this.appVersion,
      createdAt: now,
    };
    const stored = await this.store.insertWithinLimit(report, new Date(now.getTime() - BUG_RATE_WINDOW_MS), BUG_RATE_MAX);

    return stored ? { ok: true, id: report.id } : { ok: false, reason: "rate_limited" };
  }

  forget(userId: string): Promise<number> {
    return this.store.forget(userId);
  }

  purgeResolved(now: Date): Promise<number> {
    return this.store.purgeResolved(new Date(now.getTime() - BUG_RESOLVED_RETENTION_MS));
  }
}
