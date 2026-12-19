import { expect, test } from "bun:test";

import { formatShort, formatVoiceTime, levelProgress, snowflakeDate, valuesFromFacts } from "./index.ts";

test("snowflakeDate reads the creation time of a Discord id", () => {
  expect(snowflakeDate("175928847299117063")?.toISOString()).toBe("2016-04-30T11:18:25.796Z");
  expect(snowflakeDate("not-an-id")).toBeNull();
});

test("numbers and durations are formatted like the bot", () => {
  expect(formatShort(9_999)).toBe("9 999");
  expect(formatShort(12_450)).toBe("12,5 k");
  expect(formatShort(1_234_567)).toBe("1,2 M");
  expect(formatVoiceTime(3 * 3600 + 5 * 60)).toBe("3 h 05 min");
});

test("levelProgress follows 100 × level²", () => {
  expect(levelProgress(150)).toEqual({ level: 1, progress: 50 / 300 });
  expect(levelProgress(0)).toEqual({ level: 0, progress: 0 });
});

test("valuesFromFacts fills only what the facts say", () => {
  const empty = valuesFromFacts({});

  expect(empty.text).toEqual({});
  expect(empty.ratios).toEqual({});

  const { text, ratios } = valuesFromFacts({
    username: "mika",
    wallet: 1200,
    bank: 300,
    rank: null,
    xp: 150,
    voiceSeconds: 600,
    jobs: { farming: 4 },
  });

  expect(text).toMatchObject({
    "member.username": "mika",
    "economy.wallet": "1 200",
    "economy.netWorth": "1 500",
    "economy.rank": "—",
    "activity.level": "1",
    "activity.voiceTime": "10 min",
    "jobs.farming.level": "4",
  });
  expect(text["member.displayName"]).toBeUndefined();
  expect(ratios["activity.progress"]).toBeCloseTo(50 / 300);
  expect(valuesFromFacts({ wallet: 5 }).text["economy.wallet"]).toBeUndefined();
});
