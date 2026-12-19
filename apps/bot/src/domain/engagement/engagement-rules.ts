/** Au plus ce nombre de messages épinglés (sticky) par serveur. */
export const MAX_STICKIES_PER_GUILD = 10;
export const MAX_STICKY_LENGTH = 1_500;
/** Délai minimal entre deux republications d'un même sticky : un salon animé ne devient pas un flot de suppressions. */
export const STICKY_COOLDOWN_MS = 5_000;

export const MAX_OPEN_GIVEAWAYS_PER_GUILD = 5;
export const MAX_GIVEAWAY_WINNERS = 20;
export const MIN_GIVEAWAY_MS = 60_000;
export const MAX_GIVEAWAY_MS = 30 * 24 * 3_600_000;
export const MAX_PRIZE_LENGTH = 200;
/** Part maximale de la réserve du serveur qu'un seul giveaway en pièces peut engager (tous gagnants confondus). */
export const GIVEAWAY_RESERVE_SHARE_PERCENT = 25;
/** Un giveaway terminé ou annulé est effacé après ce délai. */
export const GIVEAWAY_RETENTION_DAYS = 30;

export const MIN_STARBOARD_THRESHOLD = 1;
export const MAX_STARBOARD_THRESHOLD = 50;
export const DEFAULT_STARBOARD_EMOJI = "⭐";

/** Âge minimal d'un compte Discord : une année de naissance plus récente est refusée. */
const MIN_AGE_YEARS = 13;
const EARLIEST_YEAR = 1900;

const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function daysInMonth(month: number, year: number | null): number {
  if (month === 2) {
    // Without a year, 29 February stays allowed: leap-day birthdays are real.
    return year === null || isLeapYear(year) ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidBirthday(month: number, day: number, year: number | null, now: Date): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1) {
    return false;
  }

  if (year !== null) {
    if (!Number.isInteger(year) || year < EARLIEST_YEAR || year > now.getUTCFullYear() - MIN_AGE_YEARS) {
      return false;
    }
  }

  return day <= daysInMonth(month, year);
}

/** Jour UTC `AAAA-MM-JJ`. */
export const utcDay = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Les anniversaires dont la date est le jour donné. Un 29 février est souhaité le 28 février des années non bissextiles :
 * il est donc aussi rendu par `(2, 28)` ces années-là.
 */
export function birthdayDatesFor(date: Date): readonly (readonly [month: number, day: number])[] {
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();

  return month === 2 && day === 28 && !isLeapYear(date.getUTCFullYear())
    ? [
        [2, 28],
        [2, 29],
      ]
    : [[month, day]];
}

/** Âge atteint ce jour-là, si l'année est connue. */
export function ageOn(year: number | null, date: Date): number | null {
  return year === null ? null : date.getUTCFullYear() - year;
}

/** Jours avant le prochain anniversaire (0 = aujourd'hui), à partir de `from` (jour UTC). */
export function daysUntilBirthday(month: number, day: number, from: Date): number {
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());

  for (const year of [from.getUTCFullYear(), from.getUTCFullYear() + 1, from.getUTCFullYear() + 4]) {
    // A 29 February birthday lands on 28 February in common years.
    const effectiveDay = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
    const target = Date.UTC(year, month - 1, effectiveDay);

    if (target >= start) {
      return Math.round((target - start) / 86_400_000);
    }
  }

  return 0;
}

/** Tirage de `count` gagnants distincts parmi `entrants` (Fisher-Yates partiel). `random` est injectable pour les tests. */
export function pickWinners(entrants: readonly string[], count: number, random: () => number = Math.random): readonly string[] {
  const pool = [...entrants];
  const winners: string[] = [];

  while (winners.length < count && pool.length > 0) {
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    const [picked] = pool.splice(index, 1);

    if (picked !== undefined) {
      winners.push(picked);
    }
  }

  return winners;
}

/** Pièces maximales par gagnant : `GIVEAWAY_RESERVE_SHARE_PERCENT` % de la réserve, partagés entre les gagnants. */
export function maxCoinsPerWinner(reserve: number, winners: number): number {
  return Math.floor((Math.max(reserve, 0) * GIVEAWAY_RESERVE_SHARE_PERCENT) / 100 / Math.max(winners, 1));
}

/** `true` si l'emoji demandé est une pastille d'emoji (Unicode) ou un emoji personnalisé `<:nom:id>`. */
export function parseStarboardEmoji(input: string): Readonly<{ key: string; display: string }> | null {
  const text = input.trim();
  const custom = /^<a?:([A-Za-z0-9_]{2,32}):(\d{15,25})>$/.exec(text);

  if (custom?.[1] && custom[2]) {
    return { key: custom[2], display: text };
  }

  // Unicode emoji: one grapheme made of pictographs, no letters or digits.
  if (text.length > 0 && text.length <= 16 && /\p{Extended_Pictographic}/u.test(text) && !/[\p{L}\p{N}]/u.test(text)) {
    return { key: text, display: text };
  }

  return null;
}

/** « 30m », « 2h », « 1d », « 1d12h » (ou « 1j ») → millisecondes ; `null` si illisible. */
export function parseGiveawayDuration(input: string): number | null {
  const match = /^\s*(?:(\d{1,3})\s*[dj])?\s*(?:(\d{1,4})\s*h)?\s*(?:(\d{1,6})\s*m)?\s*$/i.exec(input);

  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }

  return (Number(match[1] ?? 0) * 86_400 + Number(match[2] ?? 0) * 3_600 + Number(match[3] ?? 0) * 60) * 1_000;
}
