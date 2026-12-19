import { expect, test } from "bun:test";

import { AutomationLimiter, OriginTracker } from "@/domain/automation/automation-guards.ts";

test("le plafond par minute vaut par automatisation, puis pour tout le serveur", () => {
  const limiter = new AutomationLimiter(2, 3);

  expect([limiter.allow("g", "a", 0), limiter.allow("g", "a", 1), limiter.allow("g", "a", 2)]).toEqual([true, true, false]);
  expect(limiter.allow("g", "b", 3)).toBe(true);
  // Le serveur est à 3 : même une automatisation neuve est refusée, sans que son refus soit compté.
  expect(limiter.allow("g", "c", 4)).toBe(false);
  expect(limiter.allow("h", "c", 4)).toBe(true);
});

test("la fenêtre glisse : une minute plus tard, tout est de nouveau permis", () => {
  const limiter = new AutomationLimiter(1, 10);

  expect(limiter.allow("g", "a", 0)).toBe(true);
  expect(limiter.allow("g", "a", 59_999)).toBe(false);
  expect(limiter.allow("g", "a", 60_000)).toBe(true);
});

test("sweep libère la mémoire des fenêtres vides", () => {
  const limiter = new AutomationLimiter(5, 5);

  limiter.allow("g", "a", 0);
  expect(limiter.size).toBe(2);
  limiter.sweep(30_000);
  expect(limiter.size).toBe(2);
  limiter.sweep(60_000);
  expect(limiter.size).toBe(0);
});

test("OriginTracker : la profondeur n'est rendue qu'une fois et expire", () => {
  const origins = new OriginTracker(1_000, 10);

  origins.mark("g", "m", "r", 2, 0);
  expect(origins.take("g", "m", "r", 500)).toBe(2);
  expect(origins.take("g", "m", "r", 500)).toBe(0);

  origins.mark("g", "m", "r", 2, 0);
  expect(origins.take("g", "m", "r", 1_000)).toBe(0);
  expect(origins.take("g", "autre", "r", 0)).toBe(0);
});

test("OriginTracker est borné : le plus ancien est oublié en premier", () => {
  const origins = new OriginTracker(10_000, 2);

  origins.mark("g", "m1", "r", 1, 0);
  origins.mark("g", "m2", "r", 1, 0);
  origins.mark("g", "m3", "r", 1, 0);
  expect(origins.size).toBe(2);
  expect(origins.take("g", "m1", "r", 1)).toBe(0);
  expect(origins.take("g", "m3", "r", 1)).toBe(1);

  origins.sweep(20_000);
  expect(origins.size).toBe(0);
});
