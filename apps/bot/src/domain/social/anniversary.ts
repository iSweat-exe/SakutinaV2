import type { Marriage } from "@/domain/social/social-types.ts";

const DAY_MS = 86_400_000;

/** On souhaite l'anniversaire le jour même ou dans les deux jours qui suivent (bot éteint ou redémarré) : pas plus tard. */
export const ANNIVERSARY_GRACE_DAYS = 2;

/** Un mariage dont c'est l'anniversaire : `years` ans révolus. */
export type Anniversary = Readonly<{ marriage: Marriage; years: number; year: number }>;

/**
 * Le jour anniversaire de `year` (minuit UTC). Un mariage du 29 février est fêté le 28 février les années non bissextiles.
 */
export function anniversaryDate(marriedAt: Date, year: number): Date {
  const month = marriedAt.getUTCMonth();
  const day = marriedAt.getUTCDate();
  const date = new Date(Date.UTC(year, month, day));

  // Le 29 février d'une année non bissextile « déborde » sur mars : on revient au 28 février.
  return date.getUTCMonth() === month ? date : new Date(Date.UTC(year, month, 28));
}

/** Anniversaire à souhaiter maintenant pour ce mariage, ou `null` (pas encore un an, pas la bonne date, ou déjà souhaité). */
export function dueAnniversary(marriage: Marriage, notifiedYear: number | null, now: Date): Anniversary | null {
  const year = now.getUTCFullYear();
  const years = year - marriage.marriedAt.getUTCFullYear();

  if (years < 1 || (notifiedYear !== null && notifiedYear >= year)) {
    return null;
  }

  const since = now.getTime() - anniversaryDate(marriage.marriedAt, year).getTime();

  return since >= 0 && since < (ANNIVERSARY_GRACE_DAYS + 1) * DAY_MS ? { marriage, years, year } : null;
}

/** Le prochain anniversaire (aujourd'hui compris) : sa date et le nombre d'années révolues à ce moment-là. */
export function nextAnniversary(marriedAt: Date, now: Date): Readonly<{ date: Date; years: number }> {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let year = now.getUTCFullYear();
  let date = anniversaryDate(marriedAt, year);

  if (date.getTime() < today) {
    year += 1;
    date = anniversaryDate(marriedAt, year);
  }

  return { date, years: Math.max(0, year - marriedAt.getUTCFullYear()) };
}
