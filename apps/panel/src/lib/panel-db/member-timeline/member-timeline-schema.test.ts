import { expect, test } from "bun:test";
import { describeEntry, parseMemberTimeline } from "./member-timeline-schema";

const entry = (extra: Record<string, unknown> = {}) => ({
  at: "2026-12-01T10:00:00Z",
  category: "economy",
  action: "pay:to:b",
  coins: -40,
  xp: null,
  counterpart_id: "b",
  counterpart_name: "Bob",
  detail: { wallet_after: 160 },
  ...extra,
});
const timeline = (entries: unknown[] = [entry()], extra: Record<string, unknown> = {}) => ({
  member_id: "a",
  member_name: "Alice",
  member_avatar: null,
  entries,
  has_more: false,
  ...extra,
});

test("parseMemberTimeline accepte la forme de la fonction SQL", () => {
  expect(parseMemberTimeline(timeline())).toMatchObject({
    memberId: "a",
    memberName: "Alice",
    hasMore: false,
    entries: [{ category: "economy", coins: -40, counterpartName: "Bob" }],
  });
  expect(parseMemberTimeline(timeline([], { has_more: true }))).toMatchObject({ entries: [], hasMore: true });
});

test("parseMemberTimeline refuse ce qui n'a pas la forme attendue", () => {
  expect(parseMemberTimeline(null)).toBeNull();
  expect(parseMemberTimeline({})).toBeNull();
  expect(parseMemberTimeline(timeline([entry({ category: "casino" })]))).toBeNull();
  expect(parseMemberTimeline(timeline([entry({ at: "hier" })]))).toBeNull();
  expect(parseMemberTimeline(timeline([entry({ coins: "40" })]))).toBeNull();
  expect(parseMemberTimeline(timeline([entry({ detail: null })]))).toBeNull();
  expect(parseMemberTimeline(timeline([], { has_more: "no" }))).toBeNull();
});

test("une entrée se lit en mots, avec la contrepartie", () => {
  const read = (extra: Record<string, unknown>) => describeEntry(parseMemberTimeline(timeline([entry(extra)]))!.entries[0]!);

  expect(read({})).toBe("Paid Bob");
  expect(read({ action: "pay:from:b", coins: 36 })).toBe("Received a payment from Bob");
  expect(read({ action: "casino:slots:win", counterpart_id: null, counterpart_name: null })).toBe("Casino: slots (win)");
  expect(read({ action: "work" })).toBe("Worked");
  expect(read({ category: "xp", action: "xp:message", detail: { gains: 6 } })).toBe("XP from message (6 gains)");
  expect(read({ category: "progress", action: "level_up:3" })).toBe("Reached level 3");
  expect(read({ category: "moderation", action: "moderation.warn", detail: { role: "target" } })).toBe("warn by Bob");
});
