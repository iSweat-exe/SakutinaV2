import { describe, expect, test } from "bun:test";

import {
  MAX_SPOT_PAYOUT,
  MAX_TABLE_EXPOSURE,
  SPOTS,
  averageEdge,
  checkSlip,
  edgeOf,
  exposureOf,
  payoutOf,
  spotMax,
  totalOf,
  worstMultiple,
  type Throw,
} from "@/domain/casino/dice-table.ts";

const THROWS: Throw[] = Array.from({ length: 36 }, (_, i) => [Math.floor(i / 6) + 1, (i % 6) + 1]);

describe("dés de table : l'économie", () => {
  test("le nombre de façons de gagner de chaque case est le vrai, sur les 36 lancers", () => {
    for (const spot of SPOTS) expect(THROWS.filter((dice) => spot.wins(dice)).length).toBe(spot.ways);
  });

  test("l'avantage du casino reste entre 4 % et 6 % sur chaque case, jamais sous 3 %", () => {
    for (const spot of SPOTS) {
      expect(edgeOf(spot)).toBeGreaterThanOrEqual(0.03);
      expect(edgeOf(spot)).toBeLessThanOrEqual(0.06);
    }

    expect(averageEdge()).toBeGreaterThan(0.04);
  });

  test("couvrir moins, plus et le sept laisse le lancer perdant ou à peine rentable : aucune combinaison ne bat le casino", () => {
    // Every ordered slip of one chip on a subset of spots: its expected return is below its stake.
    for (let mask = 1; mask < 2 ** SPOTS.length; mask++) {
      const slip = Object.fromEntries(SPOTS.flatMap((spot, index) => (mask & (1 << index) ? [[spot.id, 100]] : [])));
      const mean = THROWS.reduce((sum, dice) => sum + payoutOf(slip, dice), 0) / 36;

      expect(mean).toBeLessThan(totalOf(slip));
    }
  });

  test("un pari ne rapporte jamais plus de 2 000, mise comprise", () => {
    for (const spot of SPOTS) {
      expect(
        payoutOf(
          { [spot.id]: spotMax(spot) },
          THROWS.find((dice) => spot.wins(dice))!,
        ),
      ).toBeLessThanOrEqual(MAX_SPOT_PAYOUT);
    }

    expect(spotMax(SPOTS.find((spot) => spot.id === "t2")!)).toBe(55);
    expect(spotMax(SPOTS.find((spot) => spot.id === "under")!)).toBe(200);
  });

  test("les gains sont arrondis vers le bas, en tenths exacts", () => {
    expect(payoutOf({ under: 25 }, [1, 2])).toBe(57);
    expect(payoutOf({ t3: 10 }, [1, 2])).toBe(170);
    expect(payoutOf({ seven: 5 }, [3, 4])).toBe(28);
    expect(payoutOf({ double: 10, over: 10 }, [4, 4])).toBe(57 + 23);
    expect(payoutOf({ double: 10 }, [4, 3])).toBe(0);
  });

  test("les mises sont vérifiées : cases connues, entiers, plafond par case, total dans les limites", () => {
    const limits = { min: 10, max: 500 };

    expect(checkSlip({}, limits)).toBe("empty");
    expect(checkSlip({ under: 10 }, limits)).toBeNull();
    expect(checkSlip({ nope: 10 }, limits)).toBe("bad_bet");
    expect(checkSlip({ under: 1.5 }, limits)).toBe("bad_bet");
    expect(checkSlip({ under: -5 }, limits)).toBe("bad_bet");
    expect(checkSlip({ t2: 60 }, limits)).toBe("bet_limits");
    expect(checkSlip({ under: 5 }, limits)).toBe("bet_limits");
    expect(checkSlip({ under: 200, over: 200, seven: 200 }, limits)).toBe("bet_limits");
  });

  test("l'exposition d'une table est le pire lancer pour le casino, pas la somme des gains possibles", () => {
    expect(exposureOf([{ t2: 55 }])).toBe(55 * 34 - 55);
    // Under and over cannot both win: the worst throw for the casino is the best of the two.
    expect(exposureOf([{ under: 100, over: 100 }])).toBe(230 - 200);
    expect(exposureOf([{ t2: 55 }, { t2: 55 }, { t2: 55 }, { t2: 55 }, { t2: 55 }])).toBeGreaterThan(MAX_TABLE_EXPOSURE);
    expect(worstMultiple({ t2: 55 })).toBe(33);
    expect(worstMultiple({ under: 10 })).toBe(2);
  });
});
