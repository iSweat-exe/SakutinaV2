import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresCommunityStore } from "@/database/postgres/repositories/postgres-community-store.ts";
import { DEFAULT_COMMUNITY_SETTINGS } from "@/domain/community/community-types.ts";

let client: PGlite;
let store: PostgresCommunityStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresCommunityStore(db);
  await migrate(db);
});

afterAll(async () => {
  await client.close();
});

const suggestion = (id: string, authorId: string, messageId: string, createdAt: Date, guildId = "g") => ({
  id,
  guildId,
  authorId,
  channelId: "c",
  messageId,
  createdAt,
});

test("sans réglage : les valeurs par défaut ; réglé par le panneau (écrit en base) : relu tel quel", async () => {
  expect(await store.settings("g")).toEqual(DEFAULT_COMMUNITY_SETTINGS);

  await client.exec(`
    INSERT INTO suggestion_settings (guild_id, enabled, channel_id) VALUES ('g', true, 'c1');
    INSERT INTO temp_voice_settings (guild_id, enabled, hub_channel_id, name_template, user_limit) VALUES ('g', true, 'v1', 'Salon de {user}', 4);
    INSERT INTO message_log_settings (guild_id, enabled, channel_id, log_edits, log_deletes, log_voice) VALUES ('g', true, 'c2', false, true, false);
  `);

  expect(await store.settings("g")).toEqual({
    suggestions: { enabled: true, channelId: "c1" },
    voice: { enabled: true, hubChannelId: "v1", nameTemplate: "Salon de {user}", userLimit: 4 },
    messageLog: { ...DEFAULT_COMMUNITY_SETTINGS.messageLog, enabled: true, channelId: "c2", logEdits: false, logVoice: false },
  });
  expect(await store.settings("autre")).toEqual(DEFAULT_COMMUNITY_SETTINGS);
});

test("suggestions : dernier envoi par membre et serveur, recherche par message, purge, oubli", async () => {
  const now = Date.now();
  await store.addSuggestion(suggestion("00000000-0000-0000-0000-000000000001", "a", "m-old", new Date(now - 40 * 86_400_000)));
  await store.addSuggestion(suggestion("00000000-0000-0000-0000-000000000002", "a", "m-new", new Date(now - 1_000)));
  await store.addSuggestion(suggestion("00000000-0000-0000-0000-000000000003", "b", "m-b", new Date(now)));
  await store.addSuggestion(suggestion("00000000-0000-0000-0000-000000000004", "a", "m-h", new Date(now - 500), "h"));

  expect((await store.lastSuggestionAt("g", "a"))?.getTime()).toBe(now - 1_000);
  expect((await store.lastSuggestionAt("h", "a"))?.getTime()).toBe(now - 500);
  expect(await store.lastSuggestionAt("g", "inconnu")).toBeNull();
  expect(await store.suggestionByMessage("m-b")).toMatchObject({ authorId: "b", guildId: "g" });
  expect(await store.suggestionByMessage("rien")).toBeNull();

  expect(await store.purgeSuggestions(new Date(now - 30 * 86_400_000))).toBe(1);
  expect(await store.suggestionByMessage("m-old")).toBeNull();

  await store.forgetSuggestions("g", "a");
  expect(await store.suggestionByMessage("m-new")).toBeNull();
  // Un autre serveur et un autre membre ne sont pas touchés.
  expect(await store.suggestionByMessage("m-h")).not.toBeNull();
  expect(await store.suggestionByMessage("m-b")).not.toBeNull();
});

test("vocaux temporaires : suivi, doublon ignoré, oubli", async () => {
  const at = new Date();
  await store.addTempVoice({ channelId: "t1", guildId: "g", ownerId: "zed", createdAt: at });
  await store.addTempVoice({ channelId: "t1", guildId: "g", ownerId: "autre", createdAt: at });

  expect(await store.tempVoice("t1")).toMatchObject({ ownerId: "zed" });
  expect(await store.allTempVoice()).toHaveLength(1);
  expect(await store.tempVoiceOwnedBy("g", "zed")).toMatchObject({ channelId: "t1" });
  expect(await store.tempVoiceOwnedBy("h", "zed")).toBeNull();
  expect(await store.tempVoiceOwnedBy("g", "autre")).toBeNull();
  expect(await store.removeTempVoice("t1")).toBe(true);
  expect(await store.removeTempVoice("t1")).toBe(false);
});
