import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";

// The bulk writes must leave the database exactly as the one-by-one writes do: guild "one" is written member by
// member, guild "many" in bulk, with the same inputs, and both are compared.
let client: PGlite;
let store: PostgresProgressStore;
const MEMBERS = ["a", "b", "c"];
const AT = new Date("2026-12-01T10:30:00Z");

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresProgressStore(db);
  await migrate(db);
});

afterAll(async () => {
  await client.close();
});

test("addStatsMany : mêmes compteurs que addStats, additifs et meilleurs scores", async () => {
  const rows: Array<{ memberId: string; adds: Record<string, number>; bests: Record<string, number> }> = [
    { memberId: "a", adds: { messages: 3, voice: 2 }, bests: { level: 4 } },
    { memberId: "b", adds: { messages: 1 }, bests: {} },
    { memberId: "c", adds: {}, bests: { level: 1 } },
  ];

  for (let pass = 0; pass < 2; pass++) {
    for (const row of rows) {
      await store.addStats("one", row.memberId, row.adds, row.bests);
    }

    const many = await store.addStatsMany("many", rows);

    for (const row of rows) {
      expect(many.get(row.memberId) ?? {}).toEqual(await store.statsOf("one", row.memberId));
    }
  }

  await store.addStats("one", "a", {}, { level: 2 });
  const lower = await store.addStatsMany("many", [{ memberId: "a", adds: {}, bests: { level: 2 } }]);
  expect(lower.get("a")?.level).toBe(4);
});

test("unlocksOfMany : un membre sans succès a une carte vide", async () => {
  await store.unlock("many", "a", "first_message", AT);
  const map = await store.unlocksOfMany("many", MEMBERS);

  expect([...(map.get("a")?.keys() ?? [])]).toEqual(["first_message"]);
  expect(map.get("b")?.size ?? 0).toBe(0);
});

test("assignQuestsMany + advanceQuestsMany : mêmes lignes que les écritures une à une, une quête ne se termine qu'une fois", async () => {
  const quests = [
    { questId: "q1", goal: 3 },
    { questId: "q2", goal: 10 },
  ];

  for (const memberId of MEMBERS) {
    await store.assignQuests("one", memberId, "daily", "2026-12-01", quests);
  }

  await store.assignQuestsMany(
    "many",
    "daily",
    "2026-12-01",
    MEMBERS.map((memberId) => ({ memberId, quests })),
  );
  // Assigning again changes nothing.
  await store.assignQuestsMany("many", "daily", "2026-12-01", [{ memberId: "a", quests }]);

  const steps = [
    { memberId: "a", questId: "q1", delta: 2 },
    { memberId: "a", questId: "q2", delta: 4 },
    { memberId: "b", questId: "q1", delta: 5 },
  ];
  const doneOne: string[] = [];

  for (const step of steps) {
    const result = await store.advanceQuest("one", step.memberId, "daily", "2026-12-01", step.questId, step.delta, AT);

    if (result?.completed) {
      doneOne.push(`${step.memberId}:${step.questId}`);
    }
  }

  const done = await store.advanceQuestsMany("many", "daily", "2026-12-01", steps, AT);

  expect(done.map((d) => `${d.memberId}:${d.questId}`)).toEqual(doneOne);
  expect(done).toEqual([{ memberId: "b", questId: "q1" }]);

  for (const memberId of MEMBERS) {
    const left = await store.questsOf("one", memberId, "daily", "2026-12-01");
    const right = await store.questsOf("many", memberId, "daily", "2026-12-01");
    expect(right.map(({ questId, progress, goal }) => ({ questId, progress, goal }))).toEqual(
      left.map(({ questId, progress, goal }) => ({ questId, progress, goal })),
    );
  }

  // A finished quest is not finished a second time.
  expect(await store.advanceQuestsMany("many", "daily", "2026-12-01", [{ memberId: "b", questId: "q1", delta: 1 }], AT)).toEqual([]);
});

test("contributeMany : même total que contribute, complétée une seule fois", async () => {
  await store.communityQuest("one", "2026-11-30", { questId: "c1", goal: 10 });
  await store.communityQuest("many", "2026-11-30", { questId: "c1", goal: 10 });

  await store.contribute("one", "2026-11-30", "a", 4, AT);
  const last = await store.contribute("one", "2026-11-30", "b", 7, AT);
  const first = await store.contributeMany("many", "2026-11-30", [{ memberId: "a", delta: 4 }], AT);
  const second = await store.contributeMany(
    "many",
    "2026-11-30",
    [
      { memberId: "b", delta: 5 },
      { memberId: "b", delta: 2 },
    ],
    AT,
  );

  expect(first.completed).toBe(false);
  expect(second.completed).toBe(last.completed);
  expect(second.completed).toBe(true);
  expect(second.row.progress).toBe(last.row.progress);
  expect(await store.contributors("many", "2026-11-30")).toEqual(await store.contributors("one", "2026-11-30"));

  const again = await store.contributeMany("many", "2026-11-30", [{ memberId: "a", delta: 1 }], AT);
  expect(again.completed).toBe(false);
});

test("jobsOfMany : un état par membre demandé", async () => {
  const states = await store.jobsOfMany("many", MEMBERS);

  for (const memberId of MEMBERS) {
    expect(states.get(memberId)).toEqual(await store.jobsOf("many", memberId));
  }
});

test("gainXp : une seule requête qui renvoie le total et le niveau déjà récompensé", async () => {
  expect(await store.gainXp("many", "a", 5, "message", AT)).toEqual({ total: 5, rewardedLevel: 0 });
  expect((await store.gainXp("many", "a", 500, "message", AT)).total).toBe(505);
  await store.claimLevels("many", "a", 3);
  expect((await store.gainXp("many", "a", 1, "message", AT)).rewardedLevel).toBe(3);
});
