import { expect, test } from "bun:test";

import { expectedCount, parseCount } from "@/domain/community/counting.ts";

test("seul un entier écrit en chiffres est un compte", () => {
  expect(parseCount("1")).toBe(1);
  expect(parseCount("  42 \n")).toBe(42);
  expect(parseCount("007")).toBe(7);
  for (const text of ["", "un", "4 5", "4!", "-3", "3.5", "0x10", "１２", "9999999999999999", "12 bravo"]) {
    expect(parseCount(text)).toBeNull();
  }
});

test("le premier compte est 1, puis chaque nombre suit le précédent", () => {
  expect(expectedCount(null)).toBe(1);
  expect(expectedCount(1)).toBe(2);
  expect(expectedCount(99)).toBe(100);
});
