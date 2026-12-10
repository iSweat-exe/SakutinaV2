import type { LedgerEntry } from "@/domain/economy/economy-types.ts";

/**
 * Ce que le bot compte pour chaque membre, depuis toujours (`member_stat`) : les succès, les quêtes et les métiers se
 * mesurent là-dessus. Des nombres seulement, jamais un contenu de message.
 */
export const COUNTER_METRICS = [
  "messages",
  "voice_minutes",
  "reactions",
  "work",
  "daily",
  "pay_sent",
  "casino_plays",
  "casino_wins",
  "shop_buys",
  "market_trades",
  "events_won",
  "coins_earned",
] as const;

/** Meilleurs scores : on garde le plus haut, on n'additionne pas. */
export const BEST_METRICS = ["level", "daily_streak"] as const;

export const METRICS = [...COUNTER_METRICS, ...BEST_METRICS] as const;
export type Metric = (typeof METRICS)[number];
export type CounterMetric = (typeof COUNTER_METRICS)[number];
export type BestMetric = (typeof BEST_METRICS)[number];

export const isMetric = (value: string): value is Metric => (METRICS as readonly string[]).includes(value);
export const isBestMetric = (metric: string): metric is BestMetric => (BEST_METRICS as readonly string[]).includes(metric);

/** Un changement de compteur : on ajoute `delta` (ou on retient `value` si c'est un meilleur score). */
export type MetricChange = Readonly<{ metric: Metric; delta: number } | { metric: BestMetric; best: number }>;

/** Raisons du grand livre qui rapportent de l'argent gagné « pour de bon » (pas un retrait de la banque, pas un virement reçu). */
const EARNED = /^(work|daily|event)$/;
const CASINO = /^casino:[a-z0-9-]+:(win|loss|jackpot)$/;

/**
 * Les compteurs qu'une écriture du grand livre fait avancer. `dailyStreak` est la série du compte après l'écriture.
 * Les récompenses de progression (`level:`, `achievement:`…) ne comptent pour rien : elles ne se récompensent pas elles-mêmes.
 */
export function metricsOfEntry(entry: Pick<LedgerEntry, "kind" | "reason" | "amount">, dailyStreak: number): readonly MetricChange[] {
  const { reason } = entry;
  const changes: MetricChange[] = [];

  if (reason === "work") {
    changes.push({ metric: "work", delta: 1 });
  } else if (reason === "daily") {
    changes.push({ metric: "daily", delta: 1 }, { metric: "daily_streak", best: dailyStreak });
  } else if (reason === "event") {
    changes.push({ metric: "events_won", delta: 1 });
  } else if (reason.startsWith("pay:to:")) {
    changes.push({ metric: "pay_sent", delta: 1 });
  } else if (reason.startsWith("shop:buy:")) {
    changes.push({ metric: "shop_buys", delta: 1 });
  } else if (/^market:(buy|sell|nasdaq:buy|nasdaq:sell):/.test(reason)) {
    changes.push({ metric: "market_trades", delta: 1 });
  } else if (CASINO.test(reason)) {
    changes.push({ metric: "casino_plays", delta: 1 });

    if (!reason.endsWith(":loss") && entry.kind === "earn") {
      changes.push({ metric: "casino_wins", delta: 1 });
    }
  }

  if (EARNED.test(reason) && entry.kind === "earn") {
    changes.push({ metric: "coins_earned", delta: entry.amount });
  }

  return changes;
}
