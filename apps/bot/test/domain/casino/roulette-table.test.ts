import { describe, expect, test } from "bun:test";

import { BET_KEYS, checkSlip, multiplierOf, payoutOf, wins } from "@/domain/casino/roulette-table.ts";

describe("roulette à plusieurs", () => {
  test("chaque case gagne sur les bons numéros, et le zéro ne fait gagner que lui-même", () => {
    expect(wins("n0", 0)).toBe(true);

    for (const key of BET_KEYS) {
      if (key !== "n0") expect(wins(key, 0), key).toBe(false);
    }

    expect([wins("red", 1), wins("black", 2), wins("odd", 3), wins("even", 4)]).toEqual([true, true, true, true]);
    expect([wins("low", 18), wins("low", 19), wins("high", 19)]).toEqual([true, false, true]);
    expect([wins("d1", 12), wins("d2", 13), wins("d2", 24), wins("d3", 25)]).toEqual([true, true, true, true]);
    expect([wins("c1", 1), wins("c1", 34), wins("c2", 2), wins("c3", 36)]).toEqual([true, true, true, true]);
  });

  test("les trois colonnes et les trois douzaines couvrent chacune les 36 numéros, une fois", () => {
    for (const group of [
      ["c1", "c2", "c3"],
      ["d1", "d2", "d3"],
      ["red", "black"],
      ["odd", "even"],
      ["low", "high"],
    ]) {
      for (let pocket = 1; pocket <= 36; pocket++) {
        expect(group.filter((key) => wins(key, pocket)).length, `${group} ${pocket}`).toBe(1);
      }
    }
  });

  test("gains : 35 contre 1, 2 contre 1, 1 contre 1 (mise rendue en plus) ; l'espérance reste sous 100 %", () => {
    expect([multiplierOf("n7"), multiplierOf("d2"), multiplierOf("c3"), multiplierOf("red")]).toEqual([35, 2, 2, 1]);
    expect(payoutOf({ n17: 10, red: 20, d2: 10 }, 17)).toBe(360 + 0 + 30);

    for (const key of BET_KEYS) {
      const returned = Array.from({ length: 37 }, (_, pocket) => payoutOf({ [key]: 1 }, pocket)).reduce((a, b) => a + b, 0);

      expect(returned / 37, key).toBeCloseTo(36 / 37, 10);
    }
  });

  test("une grille doit avoir des cases connues, des montants entiers et un total dans les limites", () => {
    const limits = { min: 10, max: 100 };

    expect(checkSlip({ red: 20 }, limits)).toBeNull();
    expect(checkSlip({}, limits)).toBe("empty");
    expect(checkSlip({ pink: 20 }, limits)).toBe("bad_bet");
    expect(checkSlip({ red: 1.5 }, limits)).toBe("bad_bet");
    expect(checkSlip({ red: 5 }, limits)).toBe("bet_limits");
    expect(checkSlip({ red: 60, black: 60 }, limits)).toBe("bet_limits");
  });
});
