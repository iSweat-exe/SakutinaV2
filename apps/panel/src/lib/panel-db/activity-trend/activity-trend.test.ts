import { expect, test } from "bun:test";
import { parseActivityTrend, percentChange } from "./activity-trend-schema";

const row = {
  generated_at: "2026-11-05T10:00:00Z",
  days: 7,
  buckets: [{ at: "2026-11-05T00:00:00Z", messages: 12, voice_minutes: 3 }],
  previous: { messages: 10, voice_minutes: 2 },
};

test("parseActivityTrend accepte la forme de la fonction SQL", () => {
  expect(parseActivityTrend(row)).toEqual({
    generatedAt: "2026-11-05T10:00:00Z",
    days: 7,
    buckets: [{ at: "2026-11-05T00:00:00Z", messages: 12, voiceMinutes: 3 }],
    previous: { messages: 10, voiceMinutes: 2 },
  });
});

test("parseActivityTrend refuse ce qui n'a pas la forme attendue", () => {
  expect(parseActivityTrend(null)).toBeNull();
  expect(parseActivityTrend({})).toBeNull();
  expect(parseActivityTrend({ ...row, days: 3 })).toBeNull();
  expect(parseActivityTrend({ ...row, previous: null })).toBeNull();
  expect(parseActivityTrend({ ...row, buckets: [{ at: "x", messages: 1, voice_minutes: 1 }] })).toBeNull();
  expect(parseActivityTrend({ ...row, buckets: [{ at: "2026-11-05T00:00:00Z", messages: -1, voice_minutes: 1 }] })).toBeNull();
});

test("percentChange compare deux totaux, sans diviser par zéro", () => {
  expect(percentChange(120, 100)).toBe(20);
  expect(percentChange(50, 100)).toBe(-50);
  expect(percentChange(5, 0)).toBeNull();
});
