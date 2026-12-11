import { expect, test } from "bun:test";
import { effectiveMaxBet, parseCasino } from "./casino-schema";

const game = (name: string, extra: Record<string, unknown> = {}) => ({
  game: name,
  enabled: true,
  max_bet: 500,
  rounds_24h: 3,
  house_net_24h: -40,
  ...extra,
});

const ALL = ["slots", "blackjack", "roulette", "coinflip", "dice", "wheel", "plinko"];

const casino = (games: unknown[] = ALL.map((name) => game(name))) => ({
  generated_at: "2026-11-05T10:00:00Z",
  currency_name: "pièces",
  min_bet: 10,
  games,
});

test("parseCasino accepte la forme de la fonction SQL", () => {
  const parsed = parseCasino(casino());

  expect(parsed).toMatchObject({ generatedAt: "2026-11-05T10:00:00Z", currencyName: "pièces", minBet: 10 });
  expect(parsed?.games.map((item) => item.game)).toEqual(ALL);
  expect(parsed?.games[0]).toEqual({ game: "slots", enabled: true, maxBet: 500, coveredBet: null, rounds24h: 3, houseNet24h: -40 });
  expect(parseCasino(casino(ALL.map((name) => game(name, { covered_bet: 168 }))))?.games[0]?.coveredBet).toBe(168);
});

test("parseCasino refuse ce qui n'a pas la forme attendue", () => {
  expect(parseCasino(null)).toBeNull();
  expect(parseCasino({})).toBeNull();
  expect(parseCasino({ ...casino(), generated_at: 1 })).toBeNull();
  expect(parseCasino({ ...casino(), currency_name: "  " })).toBeNull();
  expect(parseCasino({ ...casino(), min_bet: -1 })).toBeNull();
  expect(parseCasino({ ...casino(), games: "slots" })).toBeNull();
});

test("parseCasino exige les sept jeux, chacun une fois, dans l'ordre", () => {
  const all = ALL.map((name) => game(name));

  expect(parseCasino(casino(all.slice(0, 6)))).toBeNull();
  expect(parseCasino(casino([all[1], all[0], ...all.slice(2)]))).toBeNull();
  expect(parseCasino(casino([all[0], all[0], ...all.slice(2)]))).toBeNull();
  expect(parseCasino(casino([...all.slice(0, 6), game("poker")]))).toBeNull();
});

test("parseCasino refuse un jeu mal formé", () => {
  const bad = (extra: Record<string, unknown>) =>
    parseCasino(casino(ALL.map((name) => (name === "slots" ? game(name, extra) : game(name)))));

  expect(bad({ enabled: "yes" })).toBeNull();
  expect(bad({ max_bet: -9 })).toBeNull();
  expect(bad({ max_bet: 12.5 })).toBeNull();
  expect(bad({ rounds_24h: -1 })).toBeNull();
  expect(bad({ house_net_24h: "1" })).toBeNull();
  expect(bad({ house_net_24h: 0.5 })).toBeNull();
  expect(bad({})).not.toBeNull();
});

test("effectiveMaxBet : le plus petit du plafond du jeu et de ce que le compte du casino couvre", () => {
  const base = parseCasino(casino())!.games[0]!;

  expect(effectiveMaxBet(base)).toBe(500);
  expect(effectiveMaxBet({ ...base, coveredBet: 296 })).toBe(296);
  expect(effectiveMaxBet({ ...base, coveredBet: 9_000 })).toBe(500);
});
