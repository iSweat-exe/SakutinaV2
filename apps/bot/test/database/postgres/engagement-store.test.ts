import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEngagementStore } from "@/database/postgres/repositories/postgres-engagement-store.ts";

let client: PGlite;
let store: PostgresEngagementStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresEngagementStore(db);
  await migrate(db);
});

afterAll(async () => {
  await client.close();
});

const NEW = {
  guildId: "g",
  channelId: "c",
  hostId: "h",
  prize: "Lot",
  coins: 0,
  winners: 2,
  requiredRoleId: null,
  endsAt: new Date("2026-12-20T00:00:00Z"),
};

test("réglages : valeurs par défaut sans ligne, puis relus tels qu'écrits", async () => {
  expect(await store.settings("g")).toMatchObject({ starboardChannelId: null, starboardThreshold: 3, starboardEmoji: "⭐" });
  await store.saveSettings({
    guildId: "g",
    starboardChannelId: "s",
    starboardThreshold: 7,
    starboardEmoji: "🔥",
    birthdayChannelId: "b",
    birthdayRoleId: "r",
  });
  expect(await store.settings("g")).toEqual({
    guildId: "g",
    starboardChannelId: "s",
    starboardThreshold: 7,
    starboardEmoji: "🔥",
    birthdayChannelId: "b",
    birthdayRoleId: "r",
  });
});

test("sticky : la limite par serveur tient, le remplacement d'un salon ne la consomme pas", async () => {
  expect(await store.saveSticky("gs", "c1", "a", 2)).toBe(true);
  expect(await store.saveSticky("gs", "c2", "b", 2)).toBe(true);
  expect(await store.saveSticky("gs", "c3", "c", 2)).toBe(false);
  expect(await store.saveSticky("gs", "c1", "a2", 2)).toBe(true);
  await store.setStickyMessage("gs", "c1", "m1");
  expect((await store.stickies("gs")).find((sticky) => sticky.channelId === "c1")).toMatchObject({ content: "a2", lastMessageId: "m1" });
  expect(await store.removeSticky("gs", "c1")).toBe(true);
  expect(await store.removeSticky("gs", "c1")).toBe(false);
});

test("anniversaires : relevé par date, souhaité une fois par jour, rôle à retirer le lendemain, effacé par forget", async () => {
  await store.saveBirthday("gb", "m1", 12, 19, 2000);
  await store.saveBirthday("gb", "m2", 12, 19, null);
  await store.saveBirthday("gb", "m3", 1, 1, null);

  expect((await store.birthdaysOn([[12, 19]], "2026-12-19", 10)).map((entry) => entry.memberId).sort()).toEqual(["m1", "m2"]);
  await store.markCelebrated("gb", "m1", "2026-12-19", true);
  expect((await store.birthdaysOn([[12, 19]], "2026-12-19", 10)).map((entry) => entry.memberId)).toEqual(["m2"]);
  expect(await store.expiredBirthdayRoles("2026-12-19", 10)).toEqual([]);
  expect((await store.expiredBirthdayRoles("2026-12-20", 10)).map((entry) => entry.memberId)).toEqual(["m1"]);
  await store.clearBirthdayRole("gb", "m1");
  expect(await store.expiredBirthdayRoles("2026-12-20", 10)).toEqual([]);

  await store.forgetMember("gb", "m1");
  expect(await store.birthday("gb", "m1")).toBeNull();
  expect(await store.birthday("gb", "m2")).not.toBeNull();
});

test("starboard : un seul message par message source, compteur mis à jour", async () => {
  expect(await store.saveStarboardPost({ guildId: "g", sourceMessageId: "s1", boardMessageId: "b1", stars: 3 })).toBe(true);
  expect(await store.saveStarboardPost({ guildId: "g", sourceMessageId: "s1", boardMessageId: "b2", stars: 3 })).toBe(false);
  await store.updateStars("g", "s1", 5);
  expect(await store.starboardPost("g", "s1")).toEqual({ guildId: "g", sourceMessageId: "s1", boardMessageId: "b1", stars: 5 });
  await store.removeStarboardPost("g", "s1");
  expect(await store.starboardPost("g", "s1")).toBeNull();
});

test("giveaway : limite de giveaways ouverts, participation, clôture unique, purge", async () => {
  const first = await store.createGiveaway({ ...NEW, guildId: "gg" }, 2);
  const second = await store.createGiveaway({ ...NEW, guildId: "gg" }, 2);

  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(await store.createGiveaway({ ...NEW, guildId: "gg" }, 2)).toBeNull();
  if (!first) {
    throw new Error("giveaway not created");
  }

  expect(await store.toggleEntry(first.id, "gg", "a")).toBe(true);
  expect(await store.toggleEntry(first.id, "gg", "b")).toBe(true);
  expect(await store.toggleEntry(first.id, "gg", "a")).toBe(false);
  expect(await store.entryCount(first.id)).toBe(1);
  expect((await store.giveawaysOf("gg", "open", 10)).map((entry) => entry.id)).toContain(first.id);
  expect((await store.dueGiveaways(new Date("2026-12-21T00:00:00Z"), 10)).map((entry) => entry.id)).toContain(first.id);
  expect(await store.dueGiveaways(new Date("2026-12-19T00:00:00Z"), 10)).toEqual([]);

  expect(await store.close(first.id, ["b"])).toBe(true);
  expect(await store.close(first.id, ["a"])).toBe(false);
  expect(await store.cancel(first.id)).toBe(false);
  expect(await store.toggleEntry(first.id, "gg", "c")).toBeNull();
  expect(await store.giveaway(first.id)).toMatchObject({ status: "ended", winnerIds: ["b"] });
  await store.setWinners(first.id, ["z"]);
  expect((await store.giveaway(first.id))?.winnerIds).toEqual(["z"]);

  expect(await store.purgeGiveaways(new Date("2026-12-30T00:00:00Z"))).toBe(1);
  expect(await store.giveaway(first.id)).toBeNull();
  expect(await store.entrants(first.id)).toEqual([]);
  expect(await store.giveaway(second?.id ?? "")).not.toBeNull();
});
