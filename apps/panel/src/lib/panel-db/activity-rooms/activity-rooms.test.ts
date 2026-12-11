import { expect, test } from "bun:test";
import { parseActivityRooms } from "./activity-rooms-schema";

const room = { channel_id: "c1", game: "poker", phase: "open", members: 4, players: 3, spectators: 1, opened_at: "2026-11-05T09:00:00Z" };

test("parseActivityRooms accepte la forme de la fonction SQL", () => {
  const parsed = parseActivityRooms({
    generated_at: "2026-11-05T10:00:00Z",
    rooms: [room, { ...room, channel_id: "c2", game: null, phase: "voting" }],
  });

  expect(parsed?.generatedAt).toBe("2026-11-05T10:00:00Z");
  expect(parsed?.rooms).toHaveLength(2);
  expect(parsed?.rooms[0]).toMatchObject({ channelId: "c1", game: "poker", players: 3, spectators: 1 });
  expect(parsed?.rooms[1]?.game).toBeNull();
});

test("parseActivityRooms refuse ce qui n'a pas la forme attendue", () => {
  expect(parseActivityRooms(null)).toBeNull();
  expect(parseActivityRooms({})).toBeNull();
  expect(parseActivityRooms({ generated_at: 1, rooms: [] })).toBeNull();
  expect(parseActivityRooms({ generated_at: "x", rooms: [{ ...room, phase: "dancing" }] })).toBeNull();
  expect(parseActivityRooms({ generated_at: "x", rooms: [{ ...room, players: -1 }] })).toBeNull();
});
