import { expect, test } from "bun:test";
import { parsePresence } from "./presence-schema";

const seconds = { online: 10, idle: 5, dnd: 0, offline: 100 };
const valid = {
  generated_at: "2026-12-11T10:00:00Z",
  days: 7,
  members: 2,
  totals: seconds,
  daily: [{ day: "2026-12-11", ...seconds }],
  games: [{ name: "Celeste", kind: "playing", seconds: 900, players: 2 }],
};

test("parsePresence accepts the shape of the SQL function", () => {
  const parsed = parsePresence(valid);

  expect(parsed?.daily[0]).toEqual({ day: "2026-12-11", ...seconds });
  expect(parsed?.games[0]?.name).toBe("Celeste");
});

test("parsePresence refuses anything else", () => {
  expect(parsePresence(null)).toBeNull();
  expect(parsePresence({ ...valid, totals: { online: 1 } })).toBeNull();
  expect(parsePresence({ ...valid, daily: [{ day: 1, ...seconds }] })).toBeNull();
  expect(parsePresence({ ...valid, games: [{ name: "x" }] })).toBeNull();
});
