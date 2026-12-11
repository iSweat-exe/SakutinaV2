import { expect, test } from "bun:test";
import { PROGRESS_LIMITS, levelRewardFor, parseProgress } from "./progress-schema";

const progress = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  message_xp: 5,
  message_cooldown_seconds: 60,
  voice_xp: 2,
  reaction_xp: 1,
  decay_percent: 3,
  daily_xp_cap: 600,
  level_reward_bp: 2,
  level_reward_min: 20,
  level_reward_max: 5000,
  reward_budget_permille: 20,
  announce_level_up: true,
  reserve: 50000,
  budget_today: null,
  paid_today: 0,
  xp_members: 2,
  top: [{ member_id: "a", name: "Alice", avatar: null, xp: 400, level: 2 }],
  ...extra,
});

test("parseProgress accepte la forme de la fonction SQL", () => {
  expect(parseProgress(progress())).toMatchObject({
    enabled: true,
    messageXp: 5,
    levelRewardBp: 2,
    reserve: 50000,
    budgetToday: null,
    top: [{ memberId: "a", name: "Alice", level: 2 }],
  });
  expect(parseProgress(progress({ budget_today: 1000, paid_today: 120 }))).toMatchObject({ budgetToday: 1000, paidToday: 120 });
});

test("parseProgress refuse ce qui n'a pas la forme attendue ou sort des bornes", () => {
  expect(parseProgress(null)).toBeNull();
  expect(parseProgress({})).toBeNull();
  expect(parseProgress(progress({ enabled: "yes" }))).toBeNull();
  expect(parseProgress(progress({ message_xp: PROGRESS_LIMITS.messageXp.max + 1 }))).toBeNull();
  expect(parseProgress(progress({ message_cooldown_seconds: 9 }))).toBeNull();
  expect(parseProgress(progress({ reward_budget_permille: 0 }))).toBeNull();
  expect(parseProgress(progress({ decay_percent: 1.5 }))).toBeNull();
  expect(parseProgress(progress({ budget_today: -1 }))).toBeNull();
  expect(parseProgress(progress({ top: "x" }))).toBeNull();
  expect(parseProgress(progress({ top: [{ member_id: 5, xp: 1, level: 0 }] }))).toBeNull();
});

test("ce qu'un niveau rapporte : une part de la réserve, entre le minimum et le maximum", () => {
  const settings = { levelRewardBp: 2, levelRewardMin: 20, levelRewardMax: 5000 };

  expect(levelRewardFor(1_000_000, settings)).toBe(200);
  expect(levelRewardFor(100, settings)).toBe(20);
  expect(levelRewardFor(10_000_000_000, settings)).toBe(5000);
  expect(levelRewardFor(0, settings)).toBe(0);
  expect(levelRewardFor(1_000_000, { ...settings, levelRewardBp: 0 })).toBe(0);
});
