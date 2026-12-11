import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresEconomyStore } from "@/database/postgres/repositories/postgres-economy-store.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";
import { questCatalogEntries } from "@/domain/progress/quests.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, num, obj, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs et des non-membres est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let progress: PostgresProgressStore;
let economy: PostgresEconomyStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  progress = new PostgresProgressStore(db);
  economy = new PostgresEconomyStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin'), ('${MEMBER}', 'discord', 'd-member');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'd-admin', 'Admin', now()), ('g', 'd-member', 'Membre', now());
  `);
  await progress.syncCatalog(questCatalogEntries());
  await economy.pools("g");
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const features = (settings: Json) => call("panel_set_progress_features", "g", JSON.stringify(settings));

test("les réglages des quêtes : valeurs par défaut, bornes, fuseau reconnu, journalisés", async () => {
  await actAs(client, ADMIN);

  expect(await call("panel_progress_features", "g")).toMatchObject({
    quests_enabled: false,
    timezone: "Europe/Paris",
    community_mint_bp: 20,
  });
  expect(await features({ quests_enabled: true, timezone: "America/New_York", community_mint_bp: 50 })).toMatchObject({
    quests_enabled: true,
    timezone: "America/New_York",
    community_mint_bp: 50,
  });
  expect(await progress.features("g")).toEqual({
    announceChannelId: null,
    questsEnabled: true,
    timezone: "America/New_York",
    communityMintBp: 50,
    jobsEnabled: false,
    jobSwitchHours: 72,
  });

  await expect(features({ timezone: "Mars/Olympus" })).rejects.toThrow("invalid timezone");
  await expect(features({ community_mint_bp: 201 })).rejects.toThrow("invalid value");
  await expect(features({ community_mint_bp: -1 })).rejects.toThrow("invalid value");
  await expect(features({ quests_enabled: "oui" })).rejects.toThrow("invalid value");

  const audit = await client.query("SELECT 1 FROM audit_event WHERE action = 'settings.progress_features' AND guild_id = 'g'");

  expect(audit.rows).toHaveLength(1);
  await features({ timezone: "Europe/Paris", community_mint_bp: 20 });
});

test("une quête avance, se termine une seule fois et ne dépasse pas son objectif", async () => {
  const start = "2026-12-09";
  await progress.assignQuests("g", "d-member", "daily", start, [{ questId: "d_chat", goal: 20 }]);
  await progress.assignQuests("g", "d-member", "daily", start, [{ questId: "d_chat", goal: 99 }]);

  expect(await progress.questsOf("g", "d-member", "daily", start)).toMatchObject([{ questId: "d_chat", goal: 20, progress: 0 }]);
  expect(await progress.advanceQuest("g", "d-member", "daily", start, "d_chat", 15, new Date())).toMatchObject({
    progress: 15,
    completed: false,
  });
  expect(await progress.advanceQuest("g", "d-member", "daily", start, "d_chat", 15, new Date())).toMatchObject({
    progress: 20,
    completed: true,
  });
  expect(await progress.advanceQuest("g", "d-member", "daily", start, "d_chat", 1, new Date())).toBeNull();
});

test("la quête communautaire : une seule fin, contributions comptées", async () => {
  const week = "2026-11-30";
  const created = await progress.communityQuest("g", week, { questId: "c_chat", goal: 100 });

  expect(created).toMatchObject({ questId: "c_chat", goal: 100, progress: 0, doneAt: null });
  expect((await progress.communityQuest("g", week, { questId: "c_work", goal: 5 })).questId).toBe("c_chat");
  expect((await progress.contribute("g", week, "a", 60, new Date())).completed).toBe(false);
  expect((await progress.contribute("g", week, "b", 60, new Date())).completed).toBe(true);
  expect((await progress.contribute("g", week, "c", 60, new Date())).completed).toBe(false);
  expect((await progress.contributors("g", week)).map((entry) => entry.memberId).sort()).toEqual(["a", "b", "c"]);
});

test("la création d'argent : plafonnée, journalisée, comptée dans la masse monétaire du panneau", async () => {
  await actAs(client, ADMIN);
  const before = await call("panel_economy", "g");
  const minted = await economy.mintCommunity("g", 20, new Date());

  expect(minted).toBe(Math.floor((num(obj(before.pools).money_supply) * 20) / 10_000));
  expect(minted).toBeGreaterThan(0);
  expect(await economy.mintCommunity("g", 20, new Date())).toBeLessThan(minted);
  expect(obj((await call("panel_economy", "g")).pools).money_supply).toBeGreaterThan(num(obj(before.pools).money_supply));

  const overview = await call("panel_quests", "g");

  expect(overview).toMatchObject({ weekly_cap: Math.floor((num(overview.money_supply) * 20) / 10_000) });
  expect(overview.minted_7d).toBeGreaterThanOrEqual(minted);
  expect(overview.current).toBeNull();
});

test("le membre voit ses quêtes et la quête de la semaine ; l'administrateur voit l'historique", async () => {
  const week = await client.query<{ week: string }>("SELECT date_trunc('week', (now() AT TIME ZONE 'Europe/Paris'))::date::text AS week");
  const day = await client.query<{ day: string }>("SELECT (now() AT TIME ZONE 'Europe/Paris')::date::text AS day");

  await progress.assignQuests("g", "d-member", "daily", day.rows[0]!.day, [{ questId: "d_work", goal: 1 }]);
  await progress.assignQuests("g", "d-member", "weekly", week.rows[0]!.week, [{ questId: "w_chat", goal: 150 }]);
  await progress.communityQuest("g", week.rows[0]!.week, { questId: "c_voice", goal: 300 });
  await progress.contribute("g", week.rows[0]!.week, "d-member", 40, new Date());
  await progress.communityQuest("g", "2026-11-23", { questId: "c_chat", goal: 200 });

  await actAs(client, MEMBER);
  const mine = await call("panel_my_quests", "g");

  expect(
    list(mine.items)
      .map((item: Json) => item.quest_id)
      .sort(),
  ).toEqual(["d_work", "w_chat"]);
  expect(list(mine.items).find((item: Json) => item.quest_id === "w_chat")).toMatchObject({
    period: "weekly",
    name: "Regular voice",
    goal: 150,
    progress: 0,
    xp: 60,
    coins: 80,
  });
  expect(mine.community).toMatchObject({ quest_id: "c_voice", goal: 300, progress: 40, mine: 40 });

  await actAs(client, ADMIN);
  const overview = await call("panel_quests", "g");

  expect(overview.current).toMatchObject({ quest_id: "c_voice", name: "Voices carry", progress: 40, contributors: 1 });
  expect(list(overview.history).map((row: Json) => row.week_start)).toContain("2026-11-23");
});

test("/me forget efface les quêtes et la part du membre", async () => {
  await progress.forget("g", "d-member");

  expect(await progress.questsOf("g", "d-member", "daily", "2026-12-09")).toEqual([]);
  expect((await progress.contributors("g", "2026-11-30")).some((entry) => entry.memberId === "d-member")).toBe(false);
});
