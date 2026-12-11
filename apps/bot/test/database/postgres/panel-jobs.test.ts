import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";
import { JOBS, jobCatalogEntries } from "@/domain/progress/jobs.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs et des non-membres est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let store: PostgresProgressStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresProgressStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin'), ('${MEMBER}', 'discord', 'd-member');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'd-admin', 'Admin', now()), ('g', 'd-member', 'Membre', now());
  `);
  await store.syncCatalog(jobCatalogEntries());
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

test("les réglages des métiers : par défaut fermés, bornes, journalisés", async () => {
  await actAs(client, ADMIN);
  const features = (settings: Json) => call("panel_set_progress_features", "g", JSON.stringify(settings));

  expect(await call("panel_progress_features", "g")).toMatchObject({ jobs_enabled: false, job_switch_hours: 72 });
  expect(await features({ jobs_enabled: true, job_switch_hours: 24 })).toMatchObject({ jobs_enabled: true, job_switch_hours: 24 });
  expect(await store.features("g")).toMatchObject({ jobsEnabled: true, jobSwitchHours: 24 });
  await expect(features({ job_switch_hours: 721 })).rejects.toThrow("invalid value");
  await expect(features({ job_switch_hours: 1.5 })).rejects.toThrow("invalid value");
  await expect(features({ jobs_enabled: "oui" })).rejects.toThrow("invalid value");
});

test("le catalogue donne 20 niveaux par métier à l'administrateur, avec le nombre de membres et de maîtres", async () => {
  await store.chooseJob("g", "d-member", "labourer", new Date());
  await store.saveJob("g", "d-member", "labourer", 0, 20, 0);
  await actAs(client, ADMIN);
  const items = list((await call("panel_jobs", "g")).items);

  expect(items).toHaveLength(JOBS.length);
  expect(list(items[0]!.levels)).toHaveLength(20);
  expect(items.find((item: Json) => item.id === "labourer")).toMatchObject({ active: 1, masters: 1, average_level: 20 });
});

test("un membre voit son métier, ses niveaux et quand il pourra en changer", async () => {
  await actAs(client, MEMBER);
  const mine = await call("panel_my_jobs", "g");

  expect(mine).toMatchObject({ enabled: true, active: "labourer" });
  expect(new Date(String(mine.can_switch_at)).getTime()).toBeGreaterThan(Date.now());
  expect(list(mine.items).find((item: Json) => item.id === "labourer")).toMatchObject({ level: 20 });
  expect(list(mine.items).find((item: Json) => item.id === "speaker")).toMatchObject({ level: 0, progress: 0 });
});

test("saveJob ne passe que si le niveau lu est encore le bon", async () => {
  expect(await store.saveJob("g", "x", "speaker", 0, 1, 5)).toBe(true);
  expect(await store.saveJob("g", "x", "speaker", 0, 2, 0)).toBe(false);
  expect((await store.jobsOf("g", "x")).jobs.get("speaker")).toEqual({ level: 1, progress: 5 });
});

test("/me forget efface métiers et choix", async () => {
  await store.forget("g", "d-member");
  const state = await store.jobsOf("g", "d-member");

  expect(state.active).toBeNull();
  expect(state.jobs.size).toBe(0);
});
