/** Forme du JSON renvoyé par `panel_activity_trend`, et sa validation (aucune entrée/sortie). */
export const TREND_PERIODS = [1, 7, 30] as const;
export type TrendPeriod = (typeof TREND_PERIODS)[number];

export const isTrendPeriod = (value: unknown): value is TrendPeriod => (TREND_PERIODS as readonly unknown[]).includes(value);

/** Un point : une heure UTC (période de 24 h) ou un jour UTC (7 et 30 jours). */
export type TrendBucket = Readonly<{ at: string; messages: number; voiceMinutes: number }>;

export type ActivityTrend = Readonly<{
  generatedAt: string;
  days: TrendPeriod;
  buckets: ReadonlyArray<TrendBucket>;
  /** Totaux de la période de même durée qui précède. */
  previous: Readonly<{ messages: number; voiceMinutes: number }>;
}>;

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** `null` pour tout ce qui n'a pas la forme attendue. */
export function parseActivityTrend(value: unknown): ActivityTrend | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const v = value as Record<string, unknown>;
  const previous = v.previous as Record<string, unknown> | null | undefined;

  if (
    typeof v.generated_at !== "string" ||
    !isTrendPeriod(v.days) ||
    !Array.isArray(v.buckets) ||
    typeof previous !== "object" ||
    previous === null
  ) {
    return null;
  }

  if (!isCount(previous.messages) || !isCount(previous.voice_minutes)) {
    return null;
  }

  const buckets: TrendBucket[] = [];

  for (const raw of v.buckets as unknown[]) {
    const b = raw as Record<string, unknown> | null;

    if (!b || typeof b.at !== "string" || Number.isNaN(Date.parse(b.at)) || !isCount(b.messages) || !isCount(b.voice_minutes)) {
      return null;
    }

    buckets.push({ at: b.at, messages: b.messages, voiceMinutes: b.voice_minutes });
  }

  return {
    generatedAt: v.generated_at,
    days: v.days,
    buckets,
    previous: { messages: previous.messages, voiceMinutes: previous.voice_minutes },
  };
}

/** Variation en % entre deux totaux ; `null` quand la période précédente est vide (rien à comparer). */
export function percentChange(current: number, previous: number): number | null {
  return previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}
