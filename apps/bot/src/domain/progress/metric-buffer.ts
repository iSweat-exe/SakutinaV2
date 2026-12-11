import { isBestMetric, type Metric } from "@/domain/progress/metrics.ts";

export type MetricBatch = Readonly<{
  guildId: string;
  memberId: string;
  adds: Readonly<Record<string, number>>;
  bests: Readonly<Record<string, number>>;
}>;

type Pending = { guildId: string; memberId: string; adds: Record<string, number>; bests: Record<string, number> };

/**
 * Compteurs en attente d'écriture : chaque message ou minute de vocal s'ajoute ici (en mémoire, sans toucher à la base),
 * et `drain` rend le lot à écrire chaque minute.
 */
export class MetricBuffer {
  private pending = new Map<string, Pending>();

  add(guildId: string, memberId: string, metric: Metric, delta = 1): void {
    if (delta <= 0) {
      return;
    }

    const entry = this.entryOf(guildId, memberId);

    if (isBestMetric(metric)) {
      entry.bests[metric] = Math.max(entry.bests[metric] ?? 0, delta);
    } else {
      entry.adds[metric] = (entry.adds[metric] ?? 0) + delta;
    }
  }

  /** Retient `value` comme meilleur score du membre pour `metric` s'il dépasse ce qui est déjà en attente. */
  best(guildId: string, memberId: string, metric: Metric, value: number): void {
    if (value > 0) {
      const entry = this.entryOf(guildId, memberId);
      entry.bests[metric] = Math.max(entry.bests[metric] ?? 0, value);
    }
  }

  /** Rend tout ce qui attend et vide le tampon. */
  drain(): readonly MetricBatch[] {
    const batches = [...this.pending.values()];
    this.pending = new Map();

    return batches;
  }

  /** Rend ce qui attend pour ce seul membre (sa propre commande doit le voir) et le retire du tampon. */
  take(guildId: string, memberId: string): readonly MetricBatch[] {
    const key = `${guildId}:${memberId}`;
    const entry = this.pending.get(key);
    this.pending.delete(key);

    return entry ? [entry] : [];
  }

  /** `/me forget` : ce membre n'a plus rien en attente. */
  forget(guildId: string, memberId: string): void {
    this.pending.delete(`${guildId}:${memberId}`);
  }

  private entryOf(guildId: string, memberId: string): Pending {
    const key = `${guildId}:${memberId}`;
    let entry = this.pending.get(key);

    if (!entry) {
      entry = { guildId, memberId, adds: {}, bests: {} };
      this.pending.set(key, entry);
    }

    return entry;
  }
}
