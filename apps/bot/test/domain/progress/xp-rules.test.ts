import { expect, test } from "bun:test";

import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";
import { XpLimiter } from "@/domain/progress/xp-limiter.ts";
import { decayedGain, levelReward } from "@/domain/progress/xp-rules.ts";

const at = (minutes: number, day = 1) => new Date(Date.UTC(2026, 11, day, 10, minutes));

test("le gain diminue à chaque gain du jour, sans jamais passer sous 20 % de sa base (ni sous 1)", () => {
  expect(decayedGain(10, 0, 3)).toBe(10);
  expect(decayedGain(10, 1, 10)).toBe(9);
  expect(decayedGain(10, 5, 10)).toBe(5);
  expect(decayedGain(10, 500, 10)).toBe(2);
  expect(decayedGain(1, 500, 30)).toBe(1);
  expect(decayedGain(0, 0, 3)).toBe(0);
  expect(decayedGain(10, 50, 0)).toBe(10);
});

test("un niveau rapporte une part de la réserve, entre le minimum et le maximum, jamais plus que la réserve", () => {
  const settings = { levelRewardBp: 2, levelRewardMin: 20, levelRewardMax: 5000 };

  expect(levelReward(1_000_000, settings)).toBe(200);
  expect(levelReward(1_000, settings)).toBe(20);
  expect(levelReward(1_000_000_000, settings)).toBe(5000);
  expect(levelReward(10, settings)).toBe(10);
  expect(levelReward(0, settings)).toBe(0);
  expect(levelReward(1_000_000, { ...settings, levelRewardBp: 0 })).toBe(0);
});

test("messages : un seul gain par délai ; réactions : un par 30 s", () => {
  const limiter = new XpLimiter();
  const settings = { ...DEFAULT_PROGRESS_SETTINGS, enabled: true };

  expect(limiter.take("g", "a", "message", settings, at(0))).toBe(5);
  expect(limiter.take("g", "a", "message", settings, new Date(at(0).getTime() + 30_000))).toBe(0);
  expect(limiter.take("g", "a", "message", settings, at(1))).toBe(4);
  expect(limiter.take("g", "a", "reaction", settings, at(1))).toBe(1);
  expect(limiter.take("g", "a", "reaction", settings, new Date(at(1).getTime() + 10_000))).toBe(0);
  expect(limiter.take("g", "b", "message", settings, at(1))).toBe(5);
  expect(limiter.take("h", "a", "message", settings, at(1))).toBe(5);
});

test("le plafond du jour coupe le gain, et repart le lendemain", () => {
  const limiter = new XpLimiter();
  const settings = {
    ...DEFAULT_PROGRESS_SETTINGS,
    enabled: true,
    messageXp: 50,
    decayPercent: 0,
    dailyXpCap: 120,
    messageCooldownSeconds: 10,
  };

  expect(limiter.take("g", "a", "message", settings, at(0))).toBe(50);
  expect(limiter.take("g", "a", "message", settings, at(1))).toBe(50);
  expect(limiter.take("g", "a", "message", settings, at(2))).toBe(20);
  expect(limiter.take("g", "a", "message", settings, at(3))).toBe(0);
  expect(limiter.take("g", "a", "message", settings, at(0, 2))).toBe(50);
});

test("le gain dégressif de la journée s'applique par source", () => {
  const limiter = new XpLimiter();
  const settings = { ...DEFAULT_PROGRESS_SETTINGS, enabled: true, voiceXp: 10, decayPercent: 10, dailyXpCap: 0 };

  expect([0, 1, 2].map((minute) => limiter.take("g", "a", "voice", settings, at(minute)))).toEqual([10, 9, 8]);
  expect(limiter.take("g", "a", "reaction", settings, at(0))).toBe(1);
});

test("oublier un membre remet ses compteurs à zéro", () => {
  const limiter = new XpLimiter();
  const settings = { ...DEFAULT_PROGRESS_SETTINGS, enabled: true };

  limiter.take("g", "a", "message", settings, at(0));
  limiter.forget("g", "a");
  expect(limiter.take("g", "a", "message", settings, at(0))).toBe(5);
});
