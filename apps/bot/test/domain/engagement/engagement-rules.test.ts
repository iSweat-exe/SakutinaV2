import { expect, test } from "bun:test";

import {
  ageOn,
  birthdayDatesFor,
  daysUntilBirthday,
  isValidBirthday,
  maxCoinsPerWinner,
  parseGiveawayDuration,
  parseStarboardEmoji,
  pickWinners,
  utcDay,
} from "@/domain/engagement/engagement-rules.ts";

const now = new Date("2026-12-19T10:00:00Z");

test("une date d'anniversaire doit exister ; le 29 février passe sans année, pas avec une année commune", () => {
  expect(isValidBirthday(7, 14, null, now)).toBe(true);
  expect(isValidBirthday(2, 29, null, now)).toBe(true);
  expect(isValidBirthday(2, 29, 2000, now)).toBe(true);
  expect(isValidBirthday(2, 29, 2001, now)).toBe(false);
  expect(isValidBirthday(4, 31, null, now)).toBe(false);
  expect(isValidBirthday(13, 1, null, now)).toBe(false);
  expect(isValidBirthday(0, 1, null, now)).toBe(false);
});

test("l'année de naissance impose 13 ans au moins et 1900 au plus tôt", () => {
  expect(isValidBirthday(1, 1, 2013, now)).toBe(true);
  expect(isValidBirthday(1, 1, 2014, now)).toBe(false);
  expect(isValidBirthday(1, 1, 1899, now)).toBe(false);
});

test("un 29 février est souhaité le 28 février des années communes", () => {
  expect(birthdayDatesFor(new Date("2027-02-28T05:00:00Z"))).toEqual([
    [2, 28],
    [2, 29],
  ]);
  expect(birthdayDatesFor(new Date("2028-02-28T05:00:00Z"))).toEqual([[2, 28]]);
  expect(birthdayDatesFor(new Date("2028-02-29T05:00:00Z"))).toEqual([[2, 29]]);
});

test("l'âge n'existe que si l'année est connue ; les jours restants comptent en jours UTC", () => {
  expect(ageOn(2000, now)).toBe(26);
  expect(ageOn(null, now)).toBeNull();
  expect(daysUntilBirthday(12, 19, now)).toBe(0);
  expect(daysUntilBirthday(12, 20, now)).toBe(1);
  expect(daysUntilBirthday(1, 1, now)).toBe(13);
  expect(daysUntilBirthday(12, 18, now)).toBe(364);
  expect(utcDay(now)).toBe("2026-12-19");
});

test("le tirage choisit des gagnants distincts, jamais plus que de participants", () => {
  const entrants = ["a", "b", "c", "d"];
  const winners = pickWinners(entrants, 3, () => 0);

  expect(winners).toEqual(["a", "b", "c"]);
  expect(new Set(pickWinners(entrants, 3)).size).toBe(3);
  expect(pickWinners(entrants, 10)).toHaveLength(4);
  expect(pickWinners([], 2)).toEqual([]);
  expect(pickWinners(entrants, 1, () => 0.999999)).toEqual(["d"]);
});

test("un lot en pièces engage au plus le quart de la réserve, partagé entre les gagnants", () => {
  expect(maxCoinsPerWinner(1_000, 1)).toBe(250);
  expect(maxCoinsPerWinner(1_000, 5)).toBe(50);
  expect(maxCoinsPerWinner(0, 3)).toBe(0);
  expect(maxCoinsPerWinner(-5, 3)).toBe(0);
});

test("la durée d'un giveaway se lit en jours, heures et minutes", () => {
  expect(parseGiveawayDuration("30m")).toBe(30 * 60_000);
  expect(parseGiveawayDuration("2h")).toBe(2 * 3_600_000);
  expect(parseGiveawayDuration("1d12h")).toBe(36 * 3_600_000);
  expect(parseGiveawayDuration("1j")).toBe(86_400_000);
  for (const bad of ["", "abc", "12", "1h1d", "-5m"]) {
    expect(parseGiveawayDuration(bad)).toBeNull();
  }
});

test("l'emoji du starboard est un emoji Unicode ou un emoji personnalisé, jamais du texte", () => {
  expect(parseStarboardEmoji("⭐")).toEqual({ key: "⭐", display: "⭐" });
  expect(parseStarboardEmoji("<:star:123456789012345678>")).toEqual({ key: "123456789012345678", display: "<:star:123456789012345678>" });
  expect(parseStarboardEmoji("a<a:x:123456789012345678>")).toBeNull();
  for (const bad of ["", "star", "1", "⭐a", "<:s:1>"]) {
    expect(parseStarboardEmoji(bad)).toBeNull();
  }
});
