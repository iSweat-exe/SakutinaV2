import { expect, test } from "bun:test";

import { WORST_NET, type Random } from "@/domain/casino/casino-rules.ts";
import { MAX_CHANCE, MIN_CHANCE, diceWinnings, isValidChance, rollDice, theoreticalReturn as diceReturn } from "@/domain/casino/dice.ts";
import {
  BINS,
  MAX_MULTIPLE as PLINKO_MAX,
  RISKS,
  ROWS,
  dropBall,
  multiples,
  plinkoWinnings,
  theoreticalReturn as plinkoReturn,
} from "@/domain/casino/plinko.ts";
import {
  MAX_MULTIPLE as WHEEL_MAX,
  SEGMENTS,
  SEGMENT_COUNT,
  spinWheel,
  theoreticalReturn as wheelReturn,
  wheelWinnings,
} from "@/domain/casino/wheel.ts";

/** Un aléa qui rend les valeurs données, une par appel, puis recommence. */
const sequence = (...values: number[]): Random => {
  let index = 0;

  return () => values[index++ % values.length] ?? 0;
};

/**
 * Règle de l'économie fermée : un jeu rend toujours MOINS que la mise en moyenne, et son pire gain net est couvert par
 * `WORST_NET` (c'est ce que le compte du casino doit pouvoir payer). Ces tests le calculent, jeu par jeu.
 */
/** Le gain net d'une partie gagnée au plus gros multiple, arrondi au-dessus (c'est une borne). */
const worstNetOf = (maxMultiple: number) => Math.ceil(maxMultiple - 1);

test("dés : la chance se borne à 10-90 %, le gain est 97 % du multiple équitable, jamais plus", () => {
  expect([isValidChance(9), isValidChance(10), isValidChance(90), isValidChance(91), isValidChance(50.5)]).toEqual([
    false,
    true,
    true,
    false,
    false,
  ]);

  for (let chance = MIN_CHANCE; chance <= MAX_CHANCE; chance += 1) {
    expect(diceReturn(chance)).toBeCloseTo(0.97, 10);
    // Le gain arrondi à l'inférieur ne dépasse jamais le multiple théorique, quelle que soit la mise.
    for (const bet of [10, 11, 99, 1_000, 99_999]) {
      expect(chance * diceWinnings(bet, chance)).toBeLessThanOrEqual(97 * bet);
    }
  }

  // Le pire cas : 10 % de chance paie 9,7 fois la mise, soit 8,7 de gain net, sous WORST_NET.
  expect(diceWinnings(1_000, MIN_CHANCE) / 1_000 - 1).toBeLessThanOrEqual(WORST_NET.dice);
});

test("dés : « moins » et « plus » gagnent exactement `chance` fois sur cent", () => {
  for (const [side, chance] of [
    ["under", 10],
    ["under", 55],
    ["over", 10],
    ["over", 90],
  ] as const) {
    let wins = 0;

    for (let roll = 1; roll <= 100; roll += 1) {
      // random() = (roll - 1) / 100 → randomInt donne roll - 1.
      if (rollDice(sequence((roll - 1) / 100 + 0.001), side, chance, 100).won) wins += 1;
    }

    expect(wins).toBe(chance);
  }

  expect(rollDice(sequence(0), "under", 50, 100)).toMatchObject({ roll: 1, won: true, payout: 194 });
  expect(rollDice(sequence(0.999), "under", 50, 100)).toMatchObject({ roll: 100, won: false, payout: 0 });
  expect(rollDice(sequence(0.999), "over", 50, 100)).toMatchObject({ roll: 100, won: true });
});

test("roue : vingt cases, rendement 95 %, plus gros multiple couvert par WORST_NET", () => {
  expect(SEGMENT_COUNT).toBe(20);
  expect(wheelReturn()).toBeCloseTo(0.95, 10);
  expect(wheelReturn()).toBeLessThan(1);
  expect(WHEEL_MAX - 1).toBeLessThanOrEqual(WORST_NET.wheel);

  // Chaque case, jouée à l'identique : la roue rend la mise multipliée, arrondie à l'inférieur.
  for (let segment = 0; segment < SEGMENT_COUNT; segment += 1) {
    const result = spinWheel(sequence((segment + 0.5) / SEGMENT_COUNT), 15);

    expect(result.segment).toBe(segment);
    expect(result.multiple).toBe(SEGMENTS[segment]!);
    expect(result.payout).toBe(Math.floor(15 * SEGMENTS[segment]!));
  }

  expect(wheelWinnings(10, 0.5)).toBe(5);
  expect(wheelWinnings(11, 0.5)).toBe(5);
});

test("plinko : 8 rangées, 9 cases symétriques, chaque niveau rend moins que la mise, le pire gain est couvert", () => {
  expect(BINS).toBe(ROWS + 1);

  for (const risk of RISKS) {
    const table = multiples(risk);

    expect(table).toHaveLength(BINS);
    expect([...table].reverse()).toEqual([...table]);
    expect(plinkoReturn(risk)).toBeLessThan(0.97);
    expect(plinkoReturn(risk)).toBeGreaterThan(0.9);
  }

  expect(PLINKO_MAX).toBe(20);
  expect(PLINKO_MAX - 1).toBeLessThanOrEqual(WORST_NET.plinko);
  expect(plinkoWinnings(10, 0.3)).toBe(3);
});

test("plinko : la case est le nombre de virages à droite, le chemin est tiré rangée par rangée", () => {
  const allLeft = dropBall(sequence(0.1), "high", 100);
  const allRight = dropBall(sequence(0.9), "high", 100);
  const middle = dropBall(sequence(0.1, 0.9), "low", 100);

  expect(allLeft).toMatchObject({ bin: 0, multiple: 20, payout: 2_000 });
  expect(allRight).toMatchObject({ bin: 8, multiple: 20, payout: 2_000 });
  expect(allLeft.path).toHaveLength(ROWS);
  expect(middle).toMatchObject({ bin: 4, multiple: 0.5, payout: 50 });
});

test("pire gain net : chaque jeu déclare au moins ce que son plus gros multiple rapporte", () => {
  expect(worstNetOf(9.7)).toBeLessThanOrEqual(WORST_NET.dice);
  expect(worstNetOf(WHEEL_MAX)).toBeLessThanOrEqual(WORST_NET.wheel);
  expect(worstNetOf(PLINKO_MAX)).toBeLessThanOrEqual(WORST_NET.plinko);
});
