import { PGlite } from "@electric-sql/pglite";
import { afterAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresActivityStore } from "@/database/postgres/repositories/postgres-activity-store.ts";
import { PostgresMemberStore } from "@/database/postgres/repositories/postgres-member-store.ts";
import { PostgresPhaethonStore } from "@/database/postgres/repositories/postgres-phaethon-store.ts";
import { ActivityService } from "@/domain/activity/activity-service.ts";
import { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import { MemberService } from "@/domain/members/member-service.ts";
import { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import { PhaethonTracker } from "@/domain/phaethon/phaethon-tracker.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
await pglite.exec(`CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'broken'; END $$`);
afterAll(async () => {
  await pglite.close();
});

/** Makes every insert into `table` fail while `run` executes: the batch breaks halfway through. */
async function broken(table: string, run: () => Promise<void>) {
  await pglite.exec(`CREATE TRIGGER refuse BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION refuse()`);

  try {
    await run();
  } finally {
    await pglite.exec(`DROP TRIGGER refuse ON ${table}`);
  }
}

function services() {
  const activityTracker = new ActivityTracker();
  const members = new PostgresMemberStore(database);
  const activity = new ActivityService(activityTracker, new PostgresActivityStore(database), members);
  const phaethonTracker = new PhaethonTracker();
  const phaethon = new PhaethonService(phaethonTracker, new PostgresPhaethonStore(database), activity, new MemberService(members));

  return { activityTracker, activity, phaethonTracker, phaethon };
}

const facts = { characters: 5, isReply: false, attachments: 0, mentions: 0 };
const count = async (table: string, column: string, guildId: string) =>
  (await pglite.query<{ total: number }>(`SELECT coalesce(sum(${column}), 0)::int AS total FROM ${table} WHERE guild_id = '${guildId}'`))
    .rows[0]!.total;

test("un lot d'activité interrompu puis réécrit n'est compté qu'une fois", async () => {
  const { activityTracker, activity } = services();
  activityTracker.recordMessage("atomic", "m", "c", new Date(), facts);

  await broken("activity_hourly", async () => {
    expect(await activity.flush()).toBe(false);
    expect(await activity.flush()).toBe(false);
  });

  expect(await activity.flush()).toBe(true);
  expect(await count("activity_daily", "messages", "atomic")).toBe(1);
  expect(await count("activity_channel_daily", "messages", "atomic")).toBe(1);
});

test("un lot Phaéthon interrompu puis réécrit n'est compté qu'une fois", async () => {
  const { phaethonTracker, phaethon } = services();
  phaethonTracker.recordInteraction("atomic", "m", "n", new Date(), { replies: 1 });
  phaethonTracker.recordMessageHour("atomic", "m", new Date());

  await broken("member_hour_daily", async () => {
    expect(await phaethon.flush()).toBe(false);
  });

  expect(await phaethon.flush()).toBe(true);
  expect(await count("social_edge_daily", "replies", "atomic")).toBe(1);
});

test("lire un serveur n'écrit que son tampon", async () => {
  const { activityTracker, activity } = services();
  activityTracker.recordMessage("lu", "m", "c", new Date(), facts);
  activityTracker.recordMessage("voisin", "m", "c", new Date(), facts);

  await activity.leaderboard("lu", "messages", 7, 5);

  expect(await count("activity_daily", "messages", "lu")).toBe(1);
  expect(await count("activity_daily", "messages", "voisin")).toBe(0);

  await activity.flush();

  expect(await count("activity_daily", "messages", "voisin")).toBe(1);
});
