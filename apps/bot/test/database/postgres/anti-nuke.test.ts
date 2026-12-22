import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresAntiNukeStore } from "@/database/postgres/repositories/postgres-anti-nuke-store.ts";
import type { NewSnapshot } from "@/domain/anti-nuke/anti-nuke-types.ts";
import { actAs, installFakeSupabaseAuth } from "../../support/fake-supabase.ts";

// Le refus des étrangers est vérifié pour toute fonction panel_* par panel-functions.test.ts.
const OWNER = "11111111-1111-1111-1111-111111111111";
const ADMIN = "22222222-2222-2222-2222-222222222222";
const DAY = 86_400_000;
const OWNER_ID = "111111";
const ADMIN_ID = "222222";

type Panel = Readonly<{
  is_owner: boolean;
  settings: Record<string, unknown>;
  trusted: { id: string; name: string | null }[];
  candidates: { id: string; name: string; bot: boolean }[];
  missing_permissions: string[];
  snapshot: { channels: number; roles: number } | null;
  stopped_30d: number;
  restored_30d: number;
  restoring: boolean;
  pending: { action: string } | null;
  incidents: { state: string; trigger: string; actor: unknown; counts: Record<string, number>; log: { code: string }[] }[];
}>;

let client: PGlite;
let store: PostgresAntiNukeStore;

const panel = async (guild = "g") => (await client.query<{ r: Panel }>("SELECT panel_anti_nuke($1) AS r", [guild])).rows[0]!.r;
const code = async (query: string) => {
  try {
    await client.query(query);
    return null;
  } catch (failure) {
    return (failure as { code?: string }).code ?? "unknown";
  }
};
const set = (settings: unknown, guild = "g") => `SELECT panel_set_anti_nuke('${guild}', '${JSON.stringify(settings)}'::jsonb)`;

const snapshot = (guildId: string, createdAt: Date, hash: string): NewSnapshot => ({
  id: crypto.randomUUID(),
  guildId,
  createdAt,
  hash,
  channelCount: 2,
  roleCount: 1,
  data: { server: { name: "S", iconHash: null, iconData: null, verificationLevel: 0 }, roles: [], channels: [] },
  holders: [
    { roleId: "r2", memberId: "m1" },
    { roleId: "r1", memberId: "m2" },
    { roleId: "r1", memberId: "m1" },
  ],
  memberOverwrites: [{ channelId: "c1", memberId: "m1", allow: "1024", deny: "0" }],
});

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  await migrate(db);
  await installFakeSupabaseAuth(client);
  store = new PostgresAntiNukeStore(db);
  await client.exec(`
    INSERT INTO auth.identities VALUES ('${OWNER}', 'discord', '${OWNER_ID}'), ('${ADMIN}', 'discord', '${ADMIN_ID}');
    INSERT INTO panel_admin (guild_id, discord_id, role) VALUES
      ('g', '${OWNER_ID}', 'owner'), ('g', '${ADMIN_ID}', 'admin'), ('autre', '${ADMIN_ID}', 'owner');
    INSERT INTO bot_guild (guild_id, name, owner_id) VALUES ('g', 'Serveur', '${OWNER_ID}'), ('autre', 'Autre', '${ADMIN_ID}');
    INSERT INTO member_profile (guild_id, member_id, first_seen_at, display_name) VALUES ('g', '${ADMIN_ID}', now(), 'Nox');
  `);
});

afterAll(async () => {
  await client.close();
});

describe("fonctions du panneau", () => {
  test("un administrateur lit les valeurs par défaut, sans pouvoir écrire", async () => {
    await actAs(client, ADMIN);
    const data = await panel();

    expect(data.is_owner).toBe(false);
    expect(data.settings).toMatchObject({
      enabled: false,
      response: "strip",
      auto_restore: true,
      limit_channels: 3,
      restore_server: false,
    });
    expect(data.incidents).toEqual([]);
    expect(await code(set({ enabled: true }))).toBe("42501");
    expect(await code("SELECT panel_request_anti_nuke('g', 'snapshot')")).toBe("42501");
  });

  test("le propriétaire écrit ; seul ce qui est donné change, et l'action porte son nom", async () => {
    await actAs(client, OWNER);
    await client.query(set({ enabled: true, limit_bots: 2, response: "ban", trusted_ids: [ADMIN_ID, ADMIN_ID] }));
    const data = await panel();

    expect(data.is_owner).toBe(true);
    expect(data.settings).toMatchObject({ enabled: true, response: "ban", limit_bots: 2, limit_channels: 3 });
    expect(data.trusted).toEqual([{ id: ADMIN_ID, name: "Nox" }]);
    const audit = await client.query<{ actor_id: string; metadata: unknown }>(
      "SELECT actor_id, metadata FROM audit_event WHERE action = 'settings.antinuke'",
    );
    expect(audit.rows).toEqual([{ actor_id: OWNER_ID, metadata: { changed: "enabled,limit_bots,response,trusted_ids", source: "panel" } }]);
  });

  test("valeurs refusées", async () => {
    await actAs(client, OWNER);

    for (const bad of [
      {},
      { limit_channels: 0 },
      { limit_channels: 21 },
      { limit_channels: 2.5 },
      { enabled: "yes" },
      { response: "warn" },
      { trusted_ids: ["abc"] },
      { trusted_ids: Array.from({ length: 26 }, (_, index) => String(100000 + index)) },
      { updated_at: true },
    ]) {
      expect(await code(set(bad)), JSON.stringify(bad)).toBe("22023");
    }
  });

  test("les réglages d'un serveur ne touchent pas l'autre, et son propriétaire n'est pas celui d'à côté", async () => {
    await actAs(client, OWNER);
    expect(await code(set({ enabled: false }, "autre"))).toBe("42501");

    await actAs(client, ADMIN);
    expect((await panel("autre")).settings).toMatchObject({ enabled: false, limit_bots: 1 });
    expect((await panel("autre")).trusted).toEqual([]);
    expect((await panel("autre")).is_owner).toBe(true);
  });

  test("demandes : pas de restauration sans photo, une seule en attente", async () => {
    await actAs(client, OWNER);
    expect(await code("SELECT panel_request_anti_nuke('g', 'restore')")).toBe("22023");
    expect(await code("SELECT panel_request_anti_nuke('g', 'destroy')")).toBe("22023");
    await client.query("SELECT panel_request_anti_nuke('g', 'snapshot')");
    await client.query("SELECT panel_request_anti_nuke('g', 'snapshot')");

    const commands = await store.pendingCommands(10);
    expect(commands).toMatchObject([{ guildId: "g", action: "snapshot", requestedBy: OWNER_ID }]);
    expect((await panel()).pending?.action).toBe("snapshot");
    await store.finishCommand(commands[0]!.id, "done", new Date());
    expect((await panel()).pending).toBeNull();
  });
});

describe("PostgresAntiNukeStore", () => {
  test("réglages relus, et chaque serveur protégé a son tour de photo", async () => {
    expect(await store.settings("g")).toMatchObject({ enabled: true, response: "ban", limits: { bots: 2 }, trustedIds: [ADMIN_ID] });
    expect(await store.settings("inconnu")).toBeNull();

    const now = new Date();
    expect(await store.dueGuilds(new Date(now.getTime() - DAY), 5, now)).toEqual(["g"]);
    expect(await store.dueGuilds(new Date(now.getTime() - DAY), 5, now)).toEqual([]);
  });

  test("photos : porteurs paginés, permissions de membre, élagage", async () => {
    const old = snapshot("g", new Date(Date.now() - 2 * DAY), "a");
    const recent = snapshot("g", new Date(), "b");
    await store.addSnapshot(old);
    await store.addSnapshot(recent);

    expect((await store.latestSnapshot("g"))?.id).toBe(recent.id);
    expect((await store.latestSnapshot("g", recent.createdAt))?.id).toBe(old.id);
    const page = await store.holders(recent.id, null, 2);
    expect(page).toEqual([
      { roleId: "r1", memberId: "m1" },
      { roleId: "r1", memberId: "m2" },
    ]);
    expect(await store.holders(recent.id, page[1]!, 2)).toEqual([{ roleId: "r2", memberId: "m1" }]);
    expect(await store.memberOverwrites(recent.id, "c1")).toHaveLength(1);

    await store.pruneSnapshots("g", 1);
    expect(await store.findSnapshot(old.id)).toBeNull();
    await actAs(client, OWNER);
    expect((await panel()).snapshot).toMatchObject({ channels: 2, roles: 1 });
  });

  test("incident : un seul ouvert, journal, restauration et lecture par le panneau", async () => {
    const now = new Date();
    const incident = {
      id: crypto.randomUUID(),
      guildId: "g",
      trigger: "channels_deleted" as const,
      openedAt: now,
      stoppedAt: now,
      lastEventAt: now,
      closedAt: null,
      resolvedAt: null,
      snapshotId: (await store.latestSnapshot("g"))!.id,
    };

    expect(await store.createIncident(incident)).toBe(true);
    expect(await store.createIncident({ ...incident, id: crypto.randomUUID() })).toBe(false);
    await store.addActor(incident.id, "g", { actorId: "999999", name: "Rogue", bot: true, outcome: "kicked" });
    const item = { kind: "channel_delete" as const, targetId: "c1", memberId: null, name: "salon" };
    await store.addItems(incident.id, "g", [item, item, { kind: "member_ban", targetId: "m2", memberId: "m2", name: null }]);
    await store.appendLog(incident.id, { at: now, code: "limit", data: { trigger: "channels_deleted" } });

    expect((await store.openIncident("g"))?.actors).toEqual([{ actorId: "999999", name: "Rogue", bot: true, outcome: "kicked" }]);
    expect(await store.items(incident.id)).toHaveLength(2);
    expect(await store.isVictim("g", "m2", new Date(now.getTime() - DAY))).toBe(true);
    expect(await store.isVictim("autre", "m2", new Date(now.getTime() - DAY))).toBe(false);
    expect(await store.frozen("g", new Date(now.getTime() - DAY))).toBe(true);

    await store.addRestore({
      id: crypto.randomUUID(),
      guildId: "g",
      incidentId: incident.id,
      snapshotId: incident.snapshotId,
      requestedBy: null,
      full: false,
      parts: { channels: true, roles: true, bans: true, server: false },
      status: "pending",
      cursor: null,
      restoredChannels: 0,
      restoredRoles: 0,
      unbanned: 0,
      failed: 0,
      notBefore: now,
      createdAt: now,
    });
    await actAs(client, OWNER);
    expect((await panel()).restoring).toBe(true);
    const [job] = await store.dueRestores(new Date(now.getTime() + 1), 5);
    await store.updateRestore(job!.id, { status: "done", restoredChannels: 1, finishedAt: now });
    await store.resolveIncidents("g", now);
    await store.updateIncident(incident.id, { closedAt: now });

    const data = await panel();
    expect(data).toMatchObject({ stopped_30d: 1, restored_30d: 1, restoring: false });
    expect(data.incidents[0]).toMatchObject({
      state: "restored",
      trigger: "channels_deleted",
      actor: { name: "Rogue", bot: true, outcome: "kicked" },
      counts: { channel_delete: 1, member_ban: 1 },
      log: [{ code: "limit" }],
    });
    expect(await store.frozen("g", new Date(now.getTime() - DAY))).toBe(false);
    await actAs(client, ADMIN);
    expect((await panel("autre")).incidents).toEqual([]);
  });

  test("un salon recréé est réécrit dans les réglages de son seul serveur", async () => {
    await client.exec(`
      INSERT INTO guild_settings (guild_id, alert_channel_id) VALUES ('g', '555555'), ('autre', '555555')
      ON CONFLICT (guild_id) DO UPDATE SET alert_channel_id = excluded.alert_channel_id;
    `);
    await store.mapId("g", "555555", "666666");
    await store.remapReferences("g", "555555", "666666");

    const rows = await client.query<{ guild_id: string; alert_channel_id: string }>(
      "SELECT guild_id, alert_channel_id FROM guild_settings ORDER BY guild_id",
    );
    expect(rows.rows).toEqual([
      { guild_id: "autre", alert_channel_id: "555555" },
      { guild_id: "g", alert_channel_id: "666666" },
    ]);
    expect(await store.idMap("g")).toEqual(new Map([["555555", "666666"]]));
  });

  test("/me forget efface le membre des photos, des incidents et de la liste de confiance ; la purge vide le vieux", async () => {
    const latest = (await store.latestSnapshot("g"))!.id;
    await store.forget("g", "m1");
    expect(await store.holders(latest, null, 10)).toEqual([{ roleId: "r1", memberId: "m2" }]);
    expect(await store.memberOverwrites(latest, "c1")).toEqual([]);
    await store.forget("g", "999999");
    await store.forget("g", ADMIN_ID);
    await actAs(client, OWNER);
    expect((await panel()).incidents[0]?.actor).toMatchObject({ name: null });
    expect((await store.settings("g"))?.trustedIds).toEqual([]);

    expect(await store.purge(new Date(Date.now() + 100 * DAY))).toBeGreaterThan(0);
    expect((await panel()).incidents).toEqual([]);
    expect((await panel()).snapshot).toBeNull();
  });
});
