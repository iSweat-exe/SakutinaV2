import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";
import { ACHIEVEMENTS, catalogEntries } from "@/domain/progress/catalog.ts";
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
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES
      ('g', 'd-admin', 'Admin', now()), ('g', 'd-member', 'Membre', now()), ('g', 'x', 'Autre', now());
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ('g', 'c1', 'annonces', 'Général', 0);
  `);
  await store.syncCatalog(catalogEntries());
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

test("le catalogue est écrit en base et relu par l'administrateur avec le nombre de membres qui ont chaque succès", async () => {
  await store.unlock("g", "x", "first_words", new Date());
  await store.unlock("g", "d-member", "first_words", new Date());
  await actAs(client, ADMIN);
  const board = await call("panel_achievements", "g");

  expect(board.members).toBe(3);
  expect(board.items).toHaveLength(ACHIEVEMENTS.length);
  expect(list(board.items).find((item: Json) => item.id === "first_words")).toMatchObject({
    name: "First words",
    unlocked: 2,
    secret: false,
    threshold: 1,
  });
});

test("un membre voit ses succès et l'avancement ; un succès secret non débloqué reste caché", async () => {
  await store.addStats("g", "d-member", { messages: 40 }, {});
  await actAs(client, MEMBER);
  const mine = await call("panel_my_achievements", "g");
  const chatter = list(mine.items).find((item: Json) => item.id === "chatterbox");
  const secret = list(mine.items).find((item: Json) => item.id === "voice_of_the_server");

  expect(list(mine.items).find((item: Json) => item.id === "first_words")?.unlocked_at).not.toBeNull();
  expect(chatter).toMatchObject({ progress: 40, threshold: 100, unlocked_at: null });
  expect(secret).toMatchObject({ name: "???", metric: null, threshold: null, progress: null });
});

test("le salon des annonces : choisi parmi les salons connus, journalisé, effaçable", async () => {
  await actAs(client, ADMIN);

  expect(await call("panel_progress_features", "g")).toMatchObject({
    announce_channel_id: null,
    text_channels: [{ id: "c1", name: "annonces" }],
  });
  expect(await call("panel_set_progress_features", "g", JSON.stringify({ announce_channel_id: "c1" }))).toMatchObject({
    announce_channel_id: "c1",
  });
  expect(await store.announceChannel("g")).toBe("c1");

  await expect(call("panel_set_progress_features", "g", JSON.stringify({ announce_channel_id: "inconnu" }))).rejects.toThrow(
    "invalid channel",
  );
  expect(await call("panel_set_progress_features", "g", JSON.stringify({ announce_channel_id: null }))).toMatchObject({
    announce_channel_id: null,
  });

  const audit = await client.query("SELECT 1 FROM audit_event WHERE action = 'settings.progress_features' AND guild_id = 'g'");

  expect(audit.rows).toHaveLength(2);
});
