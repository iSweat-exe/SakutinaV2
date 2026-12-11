import type { CatalogEntry } from "@/domain/progress/catalog.ts";
import type { CounterMetric } from "@/domain/progress/metrics.ts";

/** Niveaux d'un métier. */
export const JOB_LEVELS = 20;

/** Un métier : un compteur à faire monter, avec 20 défis de plus en plus longs. Sans lien avec l'XP du serveur. */
export type JobDef = Readonly<{
  id: string;
  metric: CounterMetric;
  /** Objectif du niveau 1 ; chaque niveau demande environ un tiers de plus que le précédent. */
  base: number;
  en: Readonly<{ name: string; description: string }>;
}>;

export const JOBS: readonly JobDef[] = [
  {
    id: "speaker",
    metric: "voice_minutes",
    base: 30,
    en: { name: "Speaker", description: "Talk in voice channels: each level asks for more minutes." },
  },
  {
    id: "chronicler",
    metric: "messages",
    base: 60,
    en: { name: "Chronicler", description: "Keep the server's conversations going: each level asks for more messages." },
  },
  {
    id: "labourer",
    metric: "work",
    base: 3,
    en: { name: "Labourer", description: "Earn an honest living: each level asks for more shifts at work." },
  },
  {
    id: "gambler",
    metric: "casino_plays",
    base: 10,
    en: { name: "Gambler", description: "Try your luck: each level asks for more casino games." },
  },
  {
    id: "trader",
    metric: "market_trades",
    base: 2,
    en: { name: "Trader", description: "Work the markets: each level asks for more stock trades." },
  },
];

const GROWTH = 1.32;

/** Ce que demande le niveau `level` (1 à 20) : arrondi, et toujours au moins un de plus que le niveau précédent. */
export function jobTarget(job: JobDef, level: number): number {
  let target = 0;

  for (let current = 1; current <= level; current += 1) {
    const raw = job.base * GROWTH ** (current - 1);
    const step = raw >= 500 ? 25 : raw >= 100 ? 5 : 1;

    target = Math.max(target + 1, Math.round(raw / step) * step);
  }

  return target;
}

/** Récompense du niveau `level` : de l'XP et des pièces de la réserve (dans le budget du jour). */
export function jobReward(level: number): Readonly<{ xp: number; coins: number }> {
  return { xp: 20 + level * 10, coins: Math.round((60 * level ** 1.4) / 10) * 10 };
}

export const jobDef = (id: string): JobDef | undefined => JOBS.find((job) => job.id === id);

/** Le catalogue des métiers tel que le panneau le lit (`catalog_entry`, kind `job`) : les 20 niveaux avec leurs objectifs et récompenses. */
export function jobCatalogEntries(): readonly CatalogEntry[] {
  return JOBS.map((job, index): CatalogEntry => ({
    kind: "job",
    id: job.id,
    sort: index,
    data: {
      name: job.en.name,
      description: job.en.description,
      metric: job.metric,
      levels: Array.from({ length: JOB_LEVELS }, (_, level) => ({
        level: level + 1,
        target: jobTarget(job, level + 1),
        ...jobReward(level + 1),
      })),
    },
  }));
}
