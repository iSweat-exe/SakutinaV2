import { expect, test } from "bun:test";

import { makeSequenceChallenge } from "@/domain/community/challenges.ts";

/** Un tirage dont chaque appel rend la valeur suivante (puis recommence). */
const rolls = (...values: number[]) => {
  let i = 0;

  return () => values[i++ % values.length]!;
};

/** Pour chaque forme de suite, le terme demandé est bien celui qui prolonge la suite. */
test("chaque forme de suite pose une question dont la réponse prolonge la suite", () => {
  const kinds = [0, 1, 2, 3, 4].map((k) => (k + 0.01) / 5);
  const answers = new Set<string>();

  for (const kind of kinds) {
    for (const seed of [0, 0.25, 0.5, 0.75, 0.99]) {
      const { question, answer } = makeSequenceChallenge(rolls(kind, seed));
      const shown = question.replace(/, \?$/, "").split(", ").map(Number);

      expect(shown).toHaveLength(5);
      expect(shown.every(Number.isInteger)).toBe(true);
      expect(Number.isInteger(answer)).toBe(true);
      expect(answer).not.toBe(shown.at(-1));
      answers.add(`${kind}:${answer}`);
    }
  }

  expect(answers.size).toBeGreaterThan(5);
});

test("la suite arithmétique, géométrique, des carrés et de Fibonacci se prolongent correctement", () => {
  const arithmetic = makeSequenceChallenge(rolls(0.01, 0, 0));
  const terms = arithmetic.question.replace(/, \?$/, "").split(", ").map(Number);
  expect(arithmetic.answer - terms.at(-1)!).toBe(terms[1]! - terms[0]!);

  const geometric = makeSequenceChallenge(rolls(0.21, 0, 0));
  const g = geometric.question.replace(/, \?$/, "").split(", ").map(Number);
  expect(geometric.answer / g.at(-1)!).toBe(g[1]! / g[0]!);

  const squares = makeSequenceChallenge(rolls(0.41, 0));
  const s = squares.question.replace(/, \?$/, "").split(", ").map(Number);
  expect(Math.sqrt(squares.answer)).toBe(Math.sqrt(s.at(-1)!) + 1);

  const fibonacci = makeSequenceChallenge(rolls(0.61, 0));
  const f = fibonacci.question.replace(/, \?$/, "").split(", ").map(Number);
  expect(fibonacci.answer).toBe(f.at(-1)! + f.at(-2)!);
});

test("la suite à deux pas alternés reprend le pas qui suit", () => {
  const { question, answer } = makeSequenceChallenge(rolls(0.81, 0, 0, 0));
  const t = question.replace(/, \?$/, "").split(", ").map(Number);
  const steps = t.slice(1).map((value, i) => value - t[i]!);

  expect(steps[0]).not.toBe(steps[1]);
  expect(steps[2]).toBe(steps[0]);
  expect(answer - t.at(-1)!).toBe(steps[0]!);
});
