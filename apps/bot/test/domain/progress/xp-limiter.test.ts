import { describe, expect, test } from "bun:test";

import { DEFAULT_PROGRESS_SETTINGS, type ProgressSettings } from "@/domain/progress/progress-types.ts";
import { XpLimiter } from "@/domain/progress/xp-limiter.ts";

const settings = (overrides: Partial<ProgressSettings> = {}): ProgressSettings => ({
  ...DEFAULT_PROGRESS_SETTINGS,
  enabled: true,
  decayPercent: 0,
  dailyXpCap: 0,
  ...overrides,
});
const at = (seconds: number, day = "2026-12-01") => new Date(new Date(`${day}T10:00:00Z`).getTime() + seconds * 1000);

describe("anti-farm de l'XP automatique", () => {
  test("deux messages trop proches ne rapportent qu'une fois", () => {
    const limiter = new XpLimiter();

    expect(limiter.take("g", "m", "message", settings(), at(0))).toBe(5);
    expect(limiter.take("g", "m", "message", settings(), at(59))).toBe(0);
    expect(limiter.take("g", "m", "message", settings(), at(60))).toBe(5);
  });

  test("les réactions ont un délai fixe de 30 secondes, indépendant des messages", () => {
    const limiter = new XpLimiter();

    expect(limiter.take("g", "m", "reaction", settings(), at(0))).toBe(1);
    expect(limiter.take("g", "m", "reaction", settings(), at(29))).toBe(0);
    expect(limiter.take("g", "m", "reaction", settings(), at(30))).toBe(1);
    expect(limiter.take("g", "m", "message", settings(), at(30))).toBe(5);
  });

  test("le vocal n'a pas de délai", () => {
    const limiter = new XpLimiter();

    expect(limiter.take("g", "m", "voice", settings(), at(0))).toBe(2);
    expect(limiter.take("g", "m", "voice", settings(), at(1))).toBe(2);
  });

  test("le plafond journalier tronque le dernier gain puis coupe tout", () => {
    const limiter = new XpLimiter();
    const rules = settings({ dailyXpCap: 12 });

    expect(limiter.take("g", "m", "message", rules, at(0))).toBe(5);
    expect(limiter.take("g", "m", "message", rules, at(100))).toBe(5);
    expect(limiter.take("g", "m", "message", rules, at(200))).toBe(2);
    expect(limiter.take("g", "m", "message", rules, at(300))).toBe(0);
    expect(limiter.take("g", "m", "voice", rules, at(300))).toBe(0);
  });

  test("un gain refusé par le plafond ne retarde pas le prochain message", () => {
    const limiter = new XpLimiter();
    const rules = settings({ dailyXpCap: 5 });

    limiter.take("g", "m", "message", rules, at(0));
    expect(limiter.take("g", "m", "message", rules, at(100))).toBe(0);
    expect(limiter.take("g", "m", "message", settings(), at(101))).toBe(5);
  });

  test("le gain décroît au fil de la journée pour une même source", () => {
    const limiter = new XpLimiter();
    const rules = settings({ decayPercent: 50, messageCooldownSeconds: 0 });
    const gains = [0, 1, 2].map((i) => limiter.take("g", "m", "message", rules, at(i)));

    expect(gains[0]).toBe(5);
    expect(gains[1]!).toBeLessThan(gains[0]!);
    expect(gains[2]!).toBeLessThanOrEqual(gains[1]!);
  });

  test("chaque membre et chaque serveur ont leurs propres compteurs", () => {
    const limiter = new XpLimiter();

    expect(limiter.take("g", "a", "message", settings(), at(0))).toBe(5);
    expect(limiter.take("g", "b", "message", settings(), at(1))).toBe(5);
    expect(limiter.take("h", "a", "message", settings(), at(2))).toBe(5);
  });

  test("le lendemain, les compteurs repartent de zéro", () => {
    const limiter = new XpLimiter();
    const rules = settings({ dailyXpCap: 5 });

    expect(limiter.take("g", "m", "message", rules, at(0))).toBe(5);
    expect(limiter.take("g", "m", "message", rules, at(0, "2026-12-02"))).toBe(5);
  });

  test("oublier un membre (/me forget) libère son délai et son plafond", () => {
    const limiter = new XpLimiter();
    const rules = settings({ dailyXpCap: 5 });

    limiter.take("g", "m", "message", rules, at(0));
    limiter.forget("g", "m");
    expect(limiter.take("g", "m", "message", rules, at(1))).toBe(5);
  });

  test("le balayage efface les jours passés et garde le jour courant", () => {
    const limiter = new XpLimiter();
    const rules = settings({ dailyXpCap: 5 });

    limiter.take("g", "old", "message", rules, at(0, "2026-12-01"));
    limiter.take("g", "now", "message", rules, at(0, "2026-12-02"));
    limiter.sweep(at(0, "2026-12-02"));

    expect(limiter.take("g", "old", "message", rules, at(1, "2026-12-02"))).toBe(5);
    expect(limiter.take("g", "now", "message", rules, at(1, "2026-12-02"))).toBe(0);
  });
});
