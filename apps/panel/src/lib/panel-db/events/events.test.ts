import { expect, test } from "bun:test";
import { EVENT_KINDS, EVENT_LIMITS, describeInterval, orderedKinds, parseRandomEvents } from "./events-schema";

const events = (extra: Record<string, unknown> = {}) => ({
  enabled: true,
  channel_id: "t1",
  interval_minutes: 45,
  kinds: ["xp_drop", "hangman"],
  money_reward: 250,
  xp_reward: 80,
  xp_members: 7,
  text_channels: [
    { id: "t1", name: "general", category: "Text" },
    { id: "t2", name: "games", category: null },
  ],
  ...extra,
});

test("parseRandomEvents accepte la forme de la fonction SQL et remet les genres dans l'ordre de la page", () => {
  expect(parseRandomEvents(events())).toEqual({
    enabled: true,
    channelId: "t1",
    intervalMinutes: 45,
    kinds: ["xp_drop", "hangman"],
    moneyReward: 250,
    xpReward: 80,
    xpMembers: 7,
    textChannels: [
      { id: "t1", name: "general", category: "Text" },
      { id: "t2", name: "games", category: null },
    ],
  });
  expect(parseRandomEvents(events({ kinds: ["hangman", "money_drop"], channel_id: null }))).toMatchObject({
    channelId: null,
    kinds: ["money_drop", "hangman"],
  });
});

test("parseRandomEvents refuse ce qui n'a pas la forme attendue ou sort des bornes", () => {
  expect(parseRandomEvents(null)).toBeNull();
  expect(parseRandomEvents({})).toBeNull();
  expect(parseRandomEvents(events({ enabled: "yes" }))).toBeNull();
  expect(parseRandomEvents(events({ channel_id: 5 }))).toBeNull();
  expect(parseRandomEvents(events({ kinds: "math" }))).toBeNull();
  expect(parseRandomEvents(events({ kinds: ["math", "loterie"] }))).toBeNull();
  expect(parseRandomEvents(events({ interval_minutes: EVENT_LIMITS.intervalMin - 1 }))).toBeNull();
  expect(parseRandomEvents(events({ interval_minutes: EVENT_LIMITS.intervalMax + 1 }))).toBeNull();
  expect(parseRandomEvents(events({ money_reward: EVENT_LIMITS.moneyMax + 1 }))).toBeNull();
  expect(parseRandomEvents(events({ money_reward: 1.5 }))).toBeNull();
  expect(parseRandomEvents(events({ xp_reward: 9 }))).toBeNull();
  expect(parseRandomEvents(events({ xp_members: -1 }))).toBeNull();
  expect(parseRandomEvents(events({ text_channels: "x" }))).toBeNull();
});

test("les genres sont les quatre du bot, dans l'ordre de la page, sans doublon", () => {
  expect(EVENT_KINDS).toEqual([
    "money_drop",
    "xp_drop",
    "math",
    "hangman",
    "unscramble",
    "riddle",
    "typing",
    "flag",
    "react",
    "quiz",
    "sequence",
  ]);
  expect(orderedKinds(["hangman", "money_drop", "hangman"])).toEqual(["money_drop", "hangman"]);
});

test("le délai se dit en mots", () => {
  expect(describeInterval(15)).toBe("15 minutes");
  expect(describeInterval(60)).toBe("1 hour");
  expect(describeInterval(120)).toBe("2 hours");
  expect(describeInterval(90)).toBe("1.5 hours");
});
