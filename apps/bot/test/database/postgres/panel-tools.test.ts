import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresGuildStore } from "@/database/postgres/repositories/postgres-guild-store.ts";
import { PostgresToolsStore } from "@/database/postgres/repositories/postgres-tools-store.ts";
import { defaultSettings } from "@/domain/guilds/guild-types.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";
import { list, obj, type Json } from "../../support/json.ts";

// Le refus des non-administrateurs est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const ADMIN = "11111111-1111-1111-1111-111111111111";
const OTHER_ADMIN = "22222222-2222-2222-2222-222222222222";
let client: PGlite;
let tools: PostgresToolsStore;
let guilds: PostgresGuildStore;

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  tools = new PostgresToolsStore(db);
  guilds = new PostgresGuildStore(db);
  await migrate(db);
  await installFakeSupabaseAuth(client);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${ADMIN}', 'discord', 'd-admin'), ('${OTHER_ADMIN}', 'discord', 'd-other');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES ('g', 'd-admin', 'admin'), ('h', 'd-other', 'admin');
    INSERT INTO guild_channel (guild_id, channel_id, name, category, position) VALUES ('g', 'c1', 'accueil', NULL, 0), ('h', 'c9', 'autre', NULL, 0);
  `);
  await tools.replaceRoles("g", [
    { roleId: "r1", name: "Support", color: 0, position: 3, assignable: false },
    { roleId: "r2", name: "Joueur", color: 255, position: 2, assignable: true },
    { roleId: "r3", name: "Streamer", color: 0, position: 1, assignable: true },
  ]);
  await tools.replaceCategories("g", [{ categoryId: "k1", name: "Support", position: 0 }]);
  await actAs(client, ADMIN);
});

afterAll(async () => {
  await client.close();
});

const call = async (name: string, ...args: unknown[]): Promise<Json> => {
  const marks = args.map((_, index) => `$${index + 1}`).join(", ");

  return (await client.query<{ result: Json }>(`SELECT ${name}(${marks}) AS result`, args)).rows[0]!.result;
};
const set = (name: string, value: Json, guild = "g") => call(name, guild, JSON.stringify(value));
const refused = (name: string, value: Json, guild = "g") => expect(set(name, value, guild)).rejects.toThrow();

const tickets = {
  enabled: true,
  category_id: "k1",
  support_role_ids: ["r1"],
  log_channel_id: "c1",
  max_open: 2,
  panel_title: "Aide",
  panel_text: "Écrivez-nous.",
};

test("tickets : valeurs par défaut, enregistrement validé, listes à choisir", async () => {
  expect(await call("panel_tickets", "g")).toMatchObject({ enabled: false, max_open: 1, panel_title: "Support", open_count: 0 });

  const saved = await set("panel_set_tickets", tickets);
  expect(saved).toMatchObject({ enabled: true, category_id: "k1", support_role_ids: ["r1"], max_open: 2, panel_title: "Aide" });
  expect(list(saved.roles).map((role) => obj(role).id)).toEqual(["r1", "r2", "r3"]);
  expect(list(saved.categories)).toHaveLength(1);

  await refused("panel_set_tickets", { ...tickets, support_role_ids: ["inconnu"] });
  await refused("panel_set_tickets", { ...tickets, category_id: "inconnue" });
  await refused("panel_set_tickets", { ...tickets, log_channel_id: "c9" });
  await refused("panel_set_tickets", { ...tickets, max_open: 9 });
  await refused("panel_set_tickets", { ...tickets, panel_title: "" });
  await refused("panel_set_tickets", { ...tickets, enabled: "oui" });
  // Ouverts, les tickets exigent un rôle de support.
  await refused("panel_set_tickets", { ...tickets, support_role_ids: [] });
  expect(await client.query(`SELECT 1 FROM audit_event WHERE action = 'settings.tickets' AND actor_id = 'd-admin'`)).toHaveProperty(
    "rows.length",
    1,
  );
});

test("tickets : numérotation par serveur, limite, fermeture, purge et effacement d'un membre", async () => {
  const at = new Date("2026-12-01T10:00:00Z");
  const first = await tools.createTicket({ guildId: "g", channelId: "t1", openerId: "m1", at });
  const second = await tools.createTicket({ guildId: "g", channelId: "t2", openerId: "m1", at });
  const other = await tools.createTicket({ guildId: "h", channelId: "t3", openerId: "m1", at });

  expect([first.number, second.number, other.number]).toEqual([1, 2, 1]);
  expect(await tools.openTicketsOf("g", "m1")).toBe(2);
  expect((await call("panel_tickets", "g")).open_count).toBe(2);

  expect((await tools.closeTicket("t1", "staff", at))?.status).toBe("closed");
  expect(await tools.closeTicket("t1", "staff", at)).toBeNull();
  expect(await tools.openTicketsOf("g", "m1")).toBe(1);
  expect(await tools.purgeClosedTickets(new Date("2026-12-31T00:00:00Z"))).toBe(1);
  expect(await tools.forgetTickets("g", "m1")).toBe(1);
  expect(await tools.ticketByChannel("t3")).not.toBeNull();
});

const welcome = {
  welcome_enabled: true,
  welcome_channel_id: "c1",
  welcome_message: "Salut {user} !",
  farewell_enabled: false,
  farewell_channel_id: null,
  farewell_message: "Adieu {name}",
  dm_enabled: true,
  dm_message: "Bienvenue",
  auto_role_ids: ["r2"],
};

test("accueil : réglages validés, seuls les rôles que le bot peut donner sont acceptés", async () => {
  expect(await call("panel_onboarding", "g")).toMatchObject({ welcome_enabled: false, auto_role_ids: [] });
  expect(await set("panel_set_onboarding", welcome)).toMatchObject({
    welcome_enabled: true,
    welcome_channel_id: "c1",
    auto_role_ids: ["r2"],
  });
  expect(await tools.onboardingSettings("g")).toMatchObject({
    welcomeEnabled: true,
    welcomeMessage: "Salut {user} !",
    autoRoleIds: ["r2"],
  });
  expect(await tools.onboardingSettings("h")).toBeNull();

  await refused("panel_set_onboarding", { ...welcome, auto_role_ids: ["r1"] });
  await refused("panel_set_onboarding", { ...welcome, welcome_channel_id: null });
  await refused("panel_set_onboarding", { ...welcome, welcome_message: "" });
});

test("auto-modération : réglages par règle, échelle et réglages généraux, lus par le bot", async () => {
  const initial = await call("panel_automod", "g");
  expect(initial).toMatchObject({ actions_7d: 0, checked_7d: 0, window_hours: 168, filters: [], recent: [], exempt_role_ids: [] });
  // No ban step unless an administrator adds one.
  expect(list(initial.ladder)).toEqual([
    { at: 1, action: "warn", minutes: null },
    { at: 3, action: "mute", minutes: 60 },
    { at: 5, action: "mute", minutes: 1440 },
  ]);
  expect(obj(initial.rules).spam).toMatchObject({ enabled: false, action: "ladder", threshold: 5 });
  expect(obj(initial.rules).caps).toMatchObject({ action: "delete", threshold: 70 });

  const rule = (name: string, value: Json) => call("panel_set_automod_rule", "g", name, JSON.stringify(value));
  await rule("spam", { enabled: true, threshold: 8, exempt_role_ids: ["r3", "supprimé"], exempt_channel_ids: ["c1", "c9"] });
  const saved = await rule("spam", { action: "delete" });
  expect(obj(saved.rules).spam).toMatchObject({
    enabled: true,
    action: "delete",
    threshold: 8,
    exempt_role_ids: ["r3"],
    exempt_channel_ids: ["c1"],
  });

  for (const [name, value] of [
    ["spam", { threshold: 1 }],
    ["mentions", { threshold: 21 }],
    ["links", { threshold: 5 }],
    ["caps", { action: "ban" }],
    ["inconnue", { enabled: true }],
  ] as const) {
    await expect(rule(name, value)).rejects.toThrow();
  }

  const ladder = (steps: unknown, window: number) => call("panel_set_automod_ladder", "g", JSON.stringify(steps), window);
  const stepped = await ladder(
    [
      { at: 2, action: "mute", minutes: 10 },
      { at: 4, action: "ban", minutes: null },
    ],
    24,
  );
  expect(stepped.window_hours).toBe(24);
  expect(list(stepped.ladder)).toEqual([
    { at: 2, action: "mute", minutes: 10 },
    { at: 4, action: "ban", minutes: null },
  ]);
  await expect(
    ladder(
      [
        { at: 2, action: "warn" },
        { at: 2, action: "warn" },
      ],
      24,
    ),
  ).rejects.toThrow();
  await expect(ladder([], 25)).rejects.toThrow();

  // "Mute length" of the Moderation page is the first mute step.
  expect(await call("panel_set_automod", "g", null, null, null, null, null, 45)).toMatchObject({ mute_minutes: 45 });
  expect(list((await call("panel_automod", "g")).ladder)[0]).toEqual({ at: 2, action: "mute", minutes: 45 });

  expect(await call("panel_set_automod_general", "g", "c1", ["r3", "disparu"])).toMatchObject({
    log_channel_id: "c1",
    exempt_role_ids: ["r3"],
  });

  expect((await guilds.getSettings("g"))?.automod).toMatchObject({
    spam: true,
    exemptRoleIds: ["r3"],
    logChannelId: "c1",
    muteMinutes: 45,
    windowHours: 24,
    ladder: [
      { at: 2, action: "mute", minutes: 45 },
      { at: 4, action: "ban", minutes: null },
    ],
    rules: { spam: { action: "delete", threshold: 8, exemptRoleIds: ["r3"], exemptChannelIds: ["c1"] } },
  });
});

test("filtres personnalisés : création, mise à jour, portée, limite et suppression, par serveur", async () => {
  const filter = {
    name: "Nitro",
    pattern: "free\\s*nitro",
    channel_mode: "except",
    channel_ids: ["c1", "c9"],
    role_mode: "all",
    role_ids: [],
    action: "ladder",
    enabled: true,
  };
  const created = await set("panel_save_automod_filter", filter);
  const id = Number(created.saved_id);
  expect(list(created.filters)).toEqual([expect.objectContaining({ id, name: "Nitro", channel_ids: ["c1"], hits: 0, error: null })]);

  await refused("panel_save_automod_filter", { ...filter, name: " " });
  await refused("panel_save_automod_filter", { ...filter, pattern: "x".repeat(501) });
  await refused("panel_save_automod_filter", { ...filter, channel_mode: "only", channel_ids: ["c9"] });
  await refused("panel_save_automod_filter", { ...filter, role_mode: "some" });
  // Another server can neither change nor delete it.
  await actAs(client, OTHER_ADMIN);
  await refused("panel_save_automod_filter", { ...filter, id, channel_mode: "all" }, "h");
  await expect(call("panel_delete_automod_filter", "h", id)).rejects.toThrow();
  await actAs(client, ADMIN);

  await client.query("UPDATE automod_filter SET error = 'motif refusé' WHERE id = $1", [id]);
  expect(obj(list((await set("panel_save_automod_filter", { ...filter, id, enabled: false })).filters)[0])).toMatchObject({
    enabled: false,
    error: "motif refusé",
  });
  expect(obj(list((await set("panel_save_automod_filter", { ...filter, id, pattern: "scam" })).filters)[0]).error).toBeNull();

  await client.exec(`
    INSERT INTO automod_filter (guild_id, name, pattern) SELECT 'g', 'f' || n, 'x' FROM generate_series(1, 24) AS n;
  `);
  await refused("panel_save_automod_filter", filter);
  expect(list((await call("panel_delete_automod_filter", "g", id)).filters)).toHaveLength(24);
});

test("auto-modération : compteurs, dernières actions et effacement lus depuis les infractions", async () => {
  await client.exec(`
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, display_name) VALUES ('g', 'm7', now(), 'Aiko');
    INSERT INTO automod_offence (guild_id, member_id, rule, channel_id, outcome, minutes, ladder, created_at) VALUES
      ('g', 'm7', 'spam', 'c1', 'muted', 10, true, now() - interval '1 minute'),
      ('g', 'm7', 'words', 'c1', 'deleted', NULL, false, now() - interval '8 days'),
      ('h', 'm7', 'spam', 'c9', 'deleted', NULL, false, now());
    INSERT INTO automod_daily (guild_id, day, checked) VALUES
      ('g', (now() AT TIME ZONE 'utc')::date, 12), ('g', (now() AT TIME ZONE 'utc')::date - 9, 100), ('h', (now() AT TIME ZONE 'utc')::date, 5);
  `);
  const page = await call("panel_automod", "g");

  expect(page).toMatchObject({ actions_7d: 1, checked_7d: 12 });
  expect(obj(page.rules).spam).toMatchObject({ hits: 1 });
  expect(obj(page.rules).words).toMatchObject({ hits: 0 });
  expect(obj(list(page.recent)[0])).toMatchObject({
    member_id: "m7",
    name: "Aiko",
    channel_name: "accueil",
    outcome: "muted",
    minutes: 10,
  });
});

test("panneaux de rôles : création, mise à jour, publication par le bot, suppression", async () => {
  const panel = {
    title: "Rôles",
    description: "Choisissez",
    channel_id: "c1",
    mode: "single",
    items: [
      { role_id: "r2", label: "Joueur" },
      { role_id: "r3", label: "Streamer" },
    ],
  };
  const created = obj(list((await set("panel_set_role_panel", panel)).panels)[0]);

  // A new menu is a draft: nothing is posted until « Post menu ».
  expect(created).toMatchObject({ title: "Rôles", mode: "single", kind: "button", status: "draft", posted: false });
  expect(await tools.rolePanelsToSync()).toHaveLength(0);
  await call("panel_post_role_panel", "g", String(created.id));
  expect(list(created.items)).toHaveLength(2);

  const pending = await tools.rolePanelsToSync();
  expect(pending).toHaveLength(1);
  expect(pending[0]!.items.map((item) => item.roleId)).toEqual(["r2", "r3"]);

  await tools.recordRolePanelSync(pending[0]!.id, pending[0]!.revision, {
    status: "posted",
    message: { messageId: "msg1", channelId: "c1" },
  });
  expect(await tools.rolePanelsToSync()).toHaveLength(0);
  expect(await tools.rolePanel(pending[0]!.id)).toMatchObject({ status: "posted", messageId: "msg1" });

  const id = String(created.id);
  const edited = obj(
    list((await set("panel_set_role_panel", { ...panel, id, title: "Nouveau", items: [{ role_id: "r2", label: "Joueur" }] })).panels)[0],
  );
  expect(edited).toMatchObject({ title: "Nouveau", status: "pending" });
  expect(list(edited.items)).toHaveLength(1);
  const [changed] = await tools.rolePanelsToSync();
  expect(changed).toMatchObject({ postedChannelId: "c1", repost: false });

  // A change made while the bot was publishing: the menu stays to be published.
  await set("panel_set_role_panel", { ...panel, id, title: "Encore" });
  await tools.recordRolePanelSync(id, changed!.revision, { status: "posted", message: null });
  expect(await tools.rolePanelsToSync()).toHaveLength(1);

  const reactions = { ...panel, id, kind: "reaction", max_roles: 2 };
  const items = [{ role_id: "r2", label: "Joueur", emoji: "🎮", duration_seconds: 86_400 }];
  const reacting = obj(list((await set("panel_set_role_panel", { ...reactions, items })).panels)[0]);
  expect(reacting).toMatchObject({ kind: "reaction", max_roles: 2 });
  expect(list(reacting.items)[0]).toMatchObject({ emoji: "🎮", duration_seconds: 86_400 });
  expect(await tools.reactionMenus("g")).toHaveLength(1);

  await tools.countRolePicks("g", new Date().toISOString().slice(0, 10), 2);
  await tools.countRolePicks("g", new Date().toISOString().slice(0, 10), 1);
  await tools.countRolePicks("g", "2020-01-01", 5);
  expect((await call("panel_role_panels", "g")).picks_7d).toBe(3);
  expect(await tools.purgeRolePicks("2021-01-01")).toBe(1);

  expect((await call("panel_set_auto_roles", "g", JSON.stringify(["r2"]))).auto_role_ids).toEqual(["r2"]);
  await expect(call("panel_set_auto_roles", "g", JSON.stringify(["r1"]))).rejects.toThrow();

  // Reactions need one distinct emoji of the offered set per role.
  await refused("panel_set_role_panel", { ...reactions, items: [{ role_id: "r2", label: "A" }] });
  await refused("panel_set_role_panel", { ...reactions, items: [{ role_id: "r2", label: "A", emoji: "💣" }] });
  await refused("panel_set_role_panel", {
    ...reactions,
    items: [
      { role_id: "r2", label: "A", emoji: "✅" },
      { role_id: "r3", label: "B", emoji: "✅" },
    ],
  });
  await refused("panel_set_role_panel", { ...panel, items: [{ role_id: "r2", label: "A", duration_seconds: 7200 }] });
  await refused("panel_set_role_panel", { ...panel, kind: "carrier-pigeon" });
  await refused("panel_set_role_panel", { ...panel, items: [{ role_id: "r1", label: "Support" }] });
  await refused("panel_set_role_panel", {
    ...panel,
    items: [
      { role_id: "r2", label: "A" },
      { role_id: "r2", label: "B" },
    ],
  });
  await refused("panel_set_role_panel", { ...panel, id, channel_id: "c9" });
  await expect(set("panel_set_role_panel", { ...panel, id }, "h")).rejects.toThrow();

  // Un panneau publié est retiré par le bot ; il disparaît de la liste du panneau web tout de suite.
  expect(list((await call("panel_delete_role_panel", "g", id)).panels)).toHaveLength(0);
  expect((await tools.rolePanelsToSync())[0]?.status).toBe("removing");
  await tools.deleteRolePanel(id);
  expect(await tools.rolePanel(id)).toBeNull();
});

const message = { name: "regles", trigger: "!regles", match: "exact", response: "Lisez #règles.", enabled: true, cooldown_seconds: 30 };

test("messages personnalisés : création, mise à jour, suppression, validation", async () => {
  const created = await set("panel_set_custom_message", message);
  const item = obj(list(created.items)[0]);
  expect(item).toMatchObject({ name: "regles", trigger: "!regles", match: "exact", enabled: true });
  expect(await tools.customMessages("g")).toHaveLength(1);

  const updated = await set("panel_set_custom_message", { ...message, id: item.id, enabled: false });
  expect(obj(list(updated.items)[0]).enabled).toBe(false);
  expect(await tools.customMessages("g")).toHaveLength(0);

  await refused("panel_set_custom_message", { ...message, name: "Règles !" });
  await refused("panel_set_custom_message", { ...message, match: "regex" });
  await refused("panel_set_custom_message", { ...message, response: "" });
  await refused("panel_set_custom_message", { ...message, cooldown_seconds: 99999 });
  await refused("panel_set_custom_message", message);

  expect(list((await call("panel_delete_custom_message", "g", String(item.id))).items)).toHaveLength(0);
  await expect(call("panel_delete_custom_message", "g", String(item.id))).rejects.toThrow();
});

test("un administrateur d'un autre serveur n'y a pas accès", async () => {
  await actAs(client, OTHER_ADMIN);
  await expect(call("panel_tickets", "g")).rejects.toThrow();
  await expect(set("panel_set_custom_message", message)).rejects.toThrow();
  await actAs(client, ADMIN);
});
