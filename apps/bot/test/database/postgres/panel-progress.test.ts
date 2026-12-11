import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresProgressStore } from "@/database/postgres/repositories/postgres-progress-store.ts";
import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est vérifié pour toute fonction panel_* par panel-functions.test.ts :
// ici, les valeurs par défaut, la validation en base, l'audit, la chronologie et l'isolation entre serveurs.
const ADMIN = "11111111-1111-1111-1111-111111111111";
let client: PGlite;
let store: PostgresProgressStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  store = new PostgresProgressStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-admin', 'admin');
    INSERT INTO member_profile (guild_id, member_id, display_name, first_seen_at) VALUES ('g', 'a', 'Alice', now()), ('g', 'b', 'Bob', now()), ('g', 'm', 'Modo', now());
    INSERT INTO member_xp (guild_id, member_id, xp) VALUES ('g', 'a', 400), ('g', 'b', 100), ('h', 'c', 40);
    ALTER TABLE guild_treasury DISABLE TRIGGER guild_treasury_genesis;
    INSERT INTO guild_treasury (guild_id, balance) VALUES ('g', 50000);
    ALTER TABLE guild_treasury ENABLE TRIGGER guild_treasury_genesis;
  `);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};

const refused = async (name: string, ...args: unknown[]): Promise<string> => {
  try {
    await call(name, ...args);
  } catch (error) {
    return (error as Error).message;
  }

  return "";
};

const set = (guild: string, v: Partial<Record<string, unknown>> = {}) => {
  const base = {
    enabled: true,
    message_xp: 5,
    cooldown: 60,
    voice_xp: 2,
    reaction_xp: 1,
    decay: 3,
    cap: 600,
    bp: 2,
    min: 20,
    max: 5000,
    budget: 20,
    announce: true,
    ...v,
  };

  return call(
    "panel_set_progress",
    guild,
    base.enabled,
    base.message_xp,
    base.cooldown,
    base.voice_xp,
    base.reaction_xp,
    base.decay,
    base.cap,
    base.bp,
    base.min,
    base.max,
    base.budget,
    base.announce,
  );
};

test("sans réglage : coupé, valeurs par défaut, réserve, membres avec de l'XP et meilleurs membres avec leur niveau", async () => {
  const progress = await call("panel_progress", "g");

  expect(progress).toMatchObject({
    enabled: false,
    message_xp: 5,
    message_cooldown_seconds: 60,
    voice_xp: 2,
    reaction_xp: 1,
    decay_percent: 3,
    daily_xp_cap: 600,
    level_reward_bp: 2,
    reserve: 50000,
    xp_members: 2,
  });
  expect(progress.top).toEqual([
    { member_id: "a", name: "Alice", avatar: null, xp: 400, level: 2 },
    { member_id: "b", name: "Bob", avatar: null, xp: 100, level: 1 },
  ]);
  expect(await call("panel_progress", "h")).toMatchObject({ xp_members: 1, reserve: 0 });
});

test("la migration ne paie pas après coup les niveaux déjà atteints", async () => {
  const { rows } = await client.query<{ rewarded_level: number }>(
    "SELECT rewarded_level FROM member_xp WHERE guild_id = 'g' AND member_id = 'a'",
  );

  expect(rows[0]!.rewarded_level).toBe(0);
  await client.exec("UPDATE member_xp SET rewarded_level = floor(sqrt(xp / 100.0))::integer WHERE xp > 0");
});

test("réglage : valeurs vérifiées en base, relues telles quelles, journalisées avec leur auteur, sans effet sur un autre serveur", async () => {
  const saved = await set("g", { message_xp: 8, bp: 5, max: 900, announce: false });

  expect(saved).toMatchObject({ enabled: true, message_xp: 8, level_reward_bp: 5, level_reward_max: 900, announce_level_up: false });
  expect(await call("panel_progress", "h")).toMatchObject({ enabled: false, message_xp: 5 });

  const { rows } = await client.query<{ actor_id: string; metadata: Json }>(
    "SELECT actor_id, metadata FROM audit_event WHERE guild_id = 'g' AND action = 'settings.progress'",
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ actor_id: "d-admin", metadata: { messageXp: 8, levelRewardBp: 5, source: "panel" } });
});

test("le bot relit les réglages écrits par le panneau", async () => {
  expect(await store.settings("g")).toEqual({
    ...DEFAULT_PROGRESS_SETTINGS,
    enabled: true,
    messageXp: 8,
    levelRewardBp: 5,
    levelRewardMax: 900,
    announceLevelUp: false,
  });
  expect(await store.settings("autre")).toEqual(DEFAULT_PROGRESS_SETTINGS);
});

test("valeurs hors bornes refusées", async () => {
  for (const bad of [
    { message_xp: 51 },
    { cooldown: 5 },
    { voice_xp: -1 },
    { reaction_xp: 21 },
    { decay: 31 },
    { cap: 100001 },
    { bp: 101 },
    { budget: 0 },
    { budget: 201 },
    { enabled: null },
    { announce: null },
  ]) {
    expect(
      await refused(
        "panel_set_progress",
        "g",
        ...Object.values({
          enabled: true,
          message_xp: 5,
          cooldown: 60,
          voice_xp: 2,
          reaction_xp: 1,
          decay: 3,
          cap: 600,
          bp: 2,
          min: 20,
          max: 5000,
          budget: 20,
          announce: true,
          ...bad,
        }),
      ),
    ).toContain("invalid");
  }

  expect(await refused("panel_set_progress", "g", true, 5, 60, 2, 1, 3, 600, 2, 500, 100, 20, true)).toContain("invalid reward range");
});

test("le store : XP comptée par heure et par source, niveaux payés une seule fois, budget du jour partagé", async () => {
  const at = new Date("2026-12-01T10:30:00Z");

  expect((await store.gainXp("s", "a", 5, "message", at)).total).toBe(5);
  expect((await store.gainXp("s", "a", 7, "message", new Date("2026-12-01T10:45:00Z"))).total).toBe(12);
  expect((await store.gainXp("s", "a", 3, "voice", at)).total).toBe(15);

  const { rows } = await client.query<{ source: string; xp: number; gains: number }>(
    "SELECT source, xp, gains FROM xp_hourly WHERE guild_id = 's' ORDER BY source",
  );
  expect(rows).toEqual([
    { source: "message", xp: 12, gains: 2 },
    { source: "voice", xp: 3, gains: 1 },
  ]);

  expect(await store.claimLevels("s", "a", 2)).toBe(0);
  expect(await store.claimLevels("s", "a", 2)).toBe(2);
  expect(await store.claimLevels("s", "a", 3)).toBe(2);

  expect(await store.claimBudget("s", "2026-12-01", 150, 200)).toBe(150);
  expect(await store.claimBudget("s", "2026-12-01", 150, 999)).toBe(50);
  expect(await store.claimBudget("s", "2026-12-01", 10, 999)).toBe(0);
  expect(await store.claimBudget("s", "2026-12-02", 10, 20)).toBe(10);
});

test("chronologie : argent (contrepartie et solde après), XP par heure, événements de progression et modération, du plus récent au plus ancien", async () => {
  await client.exec(`
    INSERT INTO economy_ledger (id, guild_id, member_id, kind, amount, wallet_after, bank_after, reason, idempotency_key, created_at) VALUES
      (gen_random_uuid(), 'g', 'a', 'spend', 40, 160, 0, 'pay:to:b', 'k1', '2026-12-01T10:00:00Z'),
      (gen_random_uuid(), 'g', 'a', 'earn', 100, 260, 0, 'work', 'k2', '2026-12-01T09:00:00Z'),
      (gen_random_uuid(), 'g', 'b', 'earn', 36, 36, 0, 'pay:from:a', 'k3', '2026-12-01T10:00:00Z');
    INSERT INTO xp_hourly (guild_id, member_id, hour, source, xp, gains) VALUES ('g', 'a', '2026-12-01T08:00:00Z', 'message', 30, 6);
    INSERT INTO progress_event (id, guild_id, member_id, kind, ref, xp, coins, detail, occurred_at)
      VALUES (gen_random_uuid(), 'g', 'a', 'level_up', '2', 0, 200, '{"level":2}', '2026-12-01T09:30:00Z');
    INSERT INTO audit_event (id, action, guild_id, occurred_at, actor_id, target_id, metadata)
      VALUES (gen_random_uuid(), 'moderation.warn', 'g', '2026-12-01T07:00:00Z', 'm', 'a', '{"reason":"spam"}');
  `);

  const page = await call("panel_member_timeline", "g", "a", null, 50);

  expect(page).toMatchObject({ member_id: "a", member_name: "Alice", has_more: false });
  expect((page.entries as Json[]).map((entry) => [entry.category, entry.action])).toEqual([
    ["economy", "pay:to:b"],
    ["progress", "level_up:2"],
    ["economy", "work"],
    ["xp", "xp:message"],
    ["moderation", "moderation.warn"],
  ]);
  expect(list(page.entries)[0]).toMatchObject({
    coins: -40,
    counterpart_id: "b",
    counterpart_name: "Bob",
    detail: { wallet_after: 160, kind: "spend" },
  });
  expect(list(page.entries)[1]).toMatchObject({ coins: 200, detail: { level: 2 } });
  expect(list(page.entries)[3]).toMatchObject({ xp: 30, detail: { gains: 6 } });
  expect(list(page.entries)[4]).toMatchObject({
    counterpart_id: "m",
    counterpart_name: "Modo",
    detail: { reason: "spam", role: "target" },
  });

  // Les entrées d'un autre membre n'apparaissent pas ; la consultation de la première page est journalisée.
  expect((await call("panel_member_timeline", "g", "b", null, 50)).entries).toHaveLength(1);
  const { rows } = await client.query<{ actor_id: string; target_id: string }>(
    "SELECT actor_id, target_id FROM audit_event WHERE action = 'panel.member_timeline' AND target_id = 'a'",
  );
  expect(rows).toEqual([{ actor_id: "d-admin", target_id: "a" }]);
});

test("chronologie : pagination par date, indication qu'il en reste, et rien d'un autre serveur", async () => {
  const first = await call("panel_member_timeline", "g", "a", null, 2);

  expect(first.has_more).toBe(true);
  expect(first.entries).toHaveLength(2);

  const next = await call("panel_member_timeline", "g", "a", list(first.entries)[1]!.at, 2);

  expect((next.entries as Json[]).map((entry) => entry.action)).toEqual(["work", "xp:message"]);
  expect(next.has_more).toBe(true);
  expect((await call("panel_member_timeline", "h", "a", null, 50)).entries).toEqual([]);
  expect(await refused("panel_member_timeline", "g", null, null, 50)).toContain("invalid member");
});

test("oublier un membre efface sa chronologie de progression mais pas celle des autres", async () => {
  await store.record({ guildId: "g", memberId: "b", kind: "level_up", ref: "1", at: new Date(), coins: 5 });
  await store.forget("g", "a");

  const { rows } = await client.query<{ member_id: string }>("SELECT member_id FROM progress_event WHERE guild_id = 'g'");
  expect(rows).toEqual([{ member_id: "b" }]);
  expect((await client.query("SELECT 1 FROM xp_hourly WHERE guild_id = 'g' AND member_id = 'a'")).rows).toEqual([]);
});

test("la purge efface l'XP par heure de plus de 30 jours et les budgets passés", async () => {
  await store.gainXp("p", "a", 5, "message", new Date("2026-01-01T10:00:00Z"));
  await store.claimBudget("p", "2026-01-01", 1, 10);

  expect(await store.purgeExpired(new Date("2026-02-01T00:00:00Z"))).toBe(2);
});
