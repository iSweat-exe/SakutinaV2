import { expect, test } from "bun:test";

import { ANNIVERSARY_GRACE_DAYS, anniversaryDate, dueAnniversary, nextAnniversary } from "@/domain/social/anniversary.ts";
import type { Marriage } from "@/domain/social/social-types.ts";

const marriage = (marriedAt: string): Marriage => ({ id: "m", memberA: "a", memberB: "b", marriedAt: new Date(marriedAt) });
const at = (iso: string) => new Date(iso);

test("le jour anniversaire est minuit UTC de la même date ; le 29 février devient le 28 les années non bissextiles", () => {
  expect(anniversaryDate(at("2024-03-04T18:30:00Z"), 2026).toISOString()).toBe("2026-03-04T00:00:00.000Z");
  expect(anniversaryDate(at("2024-02-29T10:00:00Z"), 2025).toISOString()).toBe("2025-02-28T00:00:00.000Z");
  expect(anniversaryDate(at("2024-02-29T10:00:00Z"), 2028).toISOString()).toBe("2028-02-29T00:00:00.000Z");
});

test("à souhaiter le jour même et les deux jours suivants, pas avant, pas après, pas la première année, pas deux fois", () => {
  const wedding = marriage("2024-03-04T18:30:00Z");

  expect(dueAnniversary(wedding, null, at("2026-03-03T23:59:00Z"))).toBeNull();
  expect(dueAnniversary(wedding, null, at("2026-03-04T00:00:00Z"))).toMatchObject({ years: 2, year: 2026 });
  expect(dueAnniversary(wedding, null, at("2026-03-04T23:00:00Z"))).not.toBeNull();
  expect(dueAnniversary(wedding, null, at(`2026-03-0${4 + ANNIVERSARY_GRACE_DAYS}T23:59:00Z`))).not.toBeNull();
  expect(dueAnniversary(wedding, null, at("2026-03-08T00:00:00Z"))).toBeNull();

  // Déjà souhaité cette année : plus jamais avant l'an prochain.
  expect(dueAnniversary(wedding, 2026, at("2026-03-04T12:00:00Z"))).toBeNull();
  expect(dueAnniversary(wedding, 2025, at("2026-03-04T12:00:00Z"))).not.toBeNull();

  // Le jour du mariage même, ou la même année : ce n'est pas un anniversaire.
  expect(dueAnniversary(wedding, null, at("2024-03-04T20:00:00Z"))).toBeNull();
  expect(dueAnniversary(marriage("2025-03-04T00:00:00Z"), null, at("2025-03-04T12:00:00Z"))).toBeNull();
  expect(dueAnniversary(marriage("2025-03-04T00:00:00Z"), null, at("2026-03-04T12:00:00Z"))).toMatchObject({ years: 1 });
});

test("le prochain anniversaire : aujourd'hui compris, sinon l'an prochain ; zéro an avant le premier", () => {
  const wedding = at("2026-03-04T18:30:00Z");

  expect(nextAnniversary(wedding, at("2026-03-04T19:00:00Z"))).toEqual({ date: at("2026-03-04T00:00:00Z"), years: 0 });
  expect(nextAnniversary(wedding, at("2026-12-04T09:00:00Z"))).toEqual({ date: at("2027-03-04T00:00:00Z"), years: 1 });
  expect(nextAnniversary(at("2024-03-04T00:00:00Z"), at("2026-03-04T10:00:00Z"))).toEqual({ date: at("2026-03-04T00:00:00Z"), years: 2 });
  expect(nextAnniversary(at("2024-03-04T00:00:00Z"), at("2026-03-05T10:00:00Z"))).toEqual({ date: at("2027-03-04T00:00:00Z"), years: 3 });
});
