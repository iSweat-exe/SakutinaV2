import { PGlite } from "@electric-sql/pglite";
import { afterAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresSanctionStore } from "@/database/postgres/repositories/postgres-sanction-store.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { SanctionStore } from "@/domain/moderation/sanction-store.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

const stores: [string, () => SanctionStore][] = [
  ["mémoire", () => new MemorySanctionStore()],
  ["PostgreSQL (PGlite)", () => new PostgresSanctionStore(database)],
];

const at = (offsetMs: number) => new Date(Date.UTC(2026, 10, 5, 12) + offsetMs);
const MINUTE = 60_000;

for (const [label, create] of stores) {
  describe(`sanctions — ${label}`, () => {
    const guild = () => `g-${crypto.randomUUID()}`;
    const service = (store: SanctionStore, now = at(0)) => new SanctionService(store, () => now);

    test("un mute est actif jusqu'à sa fin, un bannissement jusqu'à ce qu'il soit levé", async () => {
      const store = create();
      const g = guild();
      const s = service(store);

      await s.recordMute(g, "m", "mod", "spam", 30 * MINUTE);
      await s.recordBan(g, "b", "admin", "raid");

      expect(await store.hasActive(g, "m", "mute", at(29 * MINUTE))).toBe(true);
      expect(await store.hasActive(g, "m", "mute", at(31 * MINUTE))).toBe(false);
      expect(await store.hasActive(g, "b", "ban", at(365 * 24 * 60 * MINUTE))).toBe(true);
      expect(await store.hasActive(g, "b", "mute", at(0))).toBe(false);
    });

    test("une nouvelle sanction du même type remplace l'active ; clear la clôt et dit combien", async () => {
      const store = create();
      const g = guild();
      const s = service(store);

      const first = await s.recordMute(g, "m", "mod", "premier", 60 * MINUTE);
      const second = await s.recordMute(g, "m", "mod", "second", 60 * MINUTE);

      expect((await store.find(first.id))?.revokedAt).not.toBeNull();
      expect((await store.find(second.id))?.revokedAt).toBeNull();
      expect(await s.clear("mute", g, "m", "admin")).toBe(1);
      expect(await s.clear("mute", g, "m", "admin")).toBe(0);
      expect(await store.find(second.id)).toMatchObject({ revokedBy: "admin" });
      // Un mute levé ne touche pas un bannissement du même membre.
      await s.recordBan(g, "m", "mod", "ban");
      expect(await s.clear("mute", g, "m", null)).toBe(0);
      expect(await store.hasActive(g, "m", "ban", at(0))).toBe(true);
    });

    test("une sanction vue dans Discord n'est enregistrée que si le bot ne la connaît pas", async () => {
      const store = create();
      const g = guild();
      const s = service(store);

      expect(await s.recordUnknownIfAbsent("ban", g, "x", "—", null)).toBe(true);
      expect(await s.recordUnknownIfAbsent("ban", g, "x", "—", null)).toBe(false);
      await s.recordBan(g, "y", "admin", "raid");
      expect(await s.recordUnknownIfAbsent("ban", g, "y", "—", null)).toBe(false);
      expect(await s.recordUnknownIfAbsent("mute", g, "z", "—", at(10 * MINUTE))).toBe(true);
      expect(await store.hasActive(g, "z", "mute", at(5 * MINUTE))).toBe(true);
    });

    test("la purge supprime les sanctions closées ou échues depuis plus de 30 jours, jamais les actives", async () => {
      const store = create();
      const g = guild();
      const day = 24 * 60 * MINUTE;

      await service(store, at(-40 * day)).recordMute(g, "vieux-mute", "mod", "x", 60 * MINUTE);
      await service(store, at(-40 * day)).recordBan(g, "vieux-leve", "admin", "x");
      await service(store, at(-35 * day)).clear("ban", g, "vieux-leve", "admin");
      await service(store, at(-40 * day)).recordBan(g, "vieux-actif", "admin", "x");
      await service(store, at(-1 * day)).recordMute(g, "recent", "mod", "x", 60 * MINUTE);

      const removed = await service(store, at(0)).purgeExpired();

      // Le mute échu et le bannissement levé, tous deux vieux de plus de 30 jours.
      expect(removed).toBeGreaterThanOrEqual(2);

      expect(await store.hasActive(g, "vieux-actif", "ban", at(0))).toBe(true);
      expect(await store.hasActive(g, "recent", "mute", at(-1 * day + 30 * MINUTE))).toBe(true);
    });

    test("un bannissement temporaire reste actif et dû jusqu'à sa levée ; un échec le repousse", async () => {
      const store = create();
      const g = guild();
      const s = service(store);
      const dueIn = async (now: number) => (await store.expiredBans(at(now), 1_000)).filter((ban) => ban.guildId === g);

      const ban = await s.recordBan(g, "b", "admin", "raid", at(60 * MINUTE));

      expect(await dueIn(59 * MINUTE)).toEqual([]);
      expect(await dueIn(61 * MINUTE)).toMatchObject([{ id: ban.id, memberId: "b", attempts: 0 }]);
      // Échu mais pas encore levé sur Discord : toujours actif, et jamais purgé.
      expect(await store.hasActive(g, "b", "ban", at(61 * MINUTE))).toBe(true);
      await service(store, at(90 * 24 * 60 * MINUTE)).purgeExpired();
      expect(await store.find(ban.id)).not.toBeNull();

      await store.postponeLift(ban.id, 1, at(70 * MINUTE));
      expect(await dueIn(61 * MINUTE)).toEqual([]);
      expect(await dueIn(71 * MINUTE)).toMatchObject([{ attempts: 1 }]);

      expect(await service(store, at(72 * MINUTE)).clear("ban", g, "b", "sakutina")).toBe(1);
      expect(await dueIn(80 * MINUTE)).toEqual([]);
    });

    test("une levée pendant le délai d'observation n'est pas réenregistrée comme sanction active", async () => {
      const store = create();
      const g = guild();
      const s = service(store);

      await s.clear("ban", g, "x", null);

      expect(await s.recordUnknownIfAbsent("ban", g, "x", "—", null, at(-1_000))).toBe(false);
      expect(await store.hasActive(g, "x", "ban", at(0))).toBe(false);
      // Un bannissement vu après la levée est bien noté.
      expect(await s.recordUnknownIfAbsent("ban", g, "x", "—", null, at(1_000))).toBe(true);
    });

    test("annulation de tout ce qu'une personne a en attente, et droits du panneau", async () => {
      const store = create();
      const g = guild();
      const add = (requestedBy: string) =>
        store.schedule({
          guildId: g,
          memberId: "m",
          kind: "mute",
          reason: "raid",
          requestedBy,
          source: "panel",
          deleteDays: 0,
          requestedAt: at(0),
          startsAt: at(0),
          endsAt: at(MINUTE),
        });
      await add("rogue");
      await add("other");

      expect(await store.cancelScheduledBy(g, "rogue", at(0))).toBe(1);
      expect((await store.scheduledOf(g, 10)).map((item) => item.requestedBy)).toEqual(["other"]);
      expect(await store.panelGrant(g, "rogue")).toEqual({ manual: false, blocked: false });
    });

    test("sanctions programmées : réservées à l'heure dite, reprises après un échec ou un arrêt, annulables avant", async () => {
      const store = create();
      const g = guild();
      const add = (memberId: string, startsAt: number) =>
        store.schedule({
          guildId: g,
          memberId,
          kind: "mute",
          reason: "raid",
          requestedBy: "admin",
          source: "command",
          deleteDays: 0,
          requestedAt: at(0),
          startsAt: at(startsAt),
          endsAt: at(startsAt + 60 * MINUTE),
        });
      const claim = async (now: number) =>
        (await store.claimDue(at(now), at(now + 5 * MINUTE), 1_000)).filter((item) => item.guildId === g);

      const later = await add("later", 30 * MINUTE);
      const soon = await add("soon", 10 * MINUTE);

      expect((await store.scheduledOf(g, 10)).map((item) => item.memberId)).toEqual(["soon", "later"]);
      expect(await claim(0)).toEqual([]);
      expect(await claim(11 * MINUTE)).toMatchObject([{ id: soon.id, attempts: 1, status: "running" }]);
      // Réservée : personne d'autre ne la prend, et elle ne s'annule plus.
      expect(await claim(12 * MINUTE)).toEqual([]);
      expect(await store.cancelScheduled(g, soon.id, at(12 * MINUTE))).toBeNull();
      // Le processus est mort avant d'écrire le résultat : la réservation expire.
      expect(await claim(17 * MINUTE)).toMatchObject([{ id: soon.id, attempts: 2 }]);

      await store.retryScheduled(soon.id, at(20 * MINUTE), "Service Unavailable");
      expect(await claim(19 * MINUTE)).toEqual([]);
      expect(await claim(21 * MINUTE)).toMatchObject([{ id: soon.id, attempts: 3, error: "Service Unavailable" }]);
      await store.finishScheduled(soon.id, "done", at(21 * MINUTE));

      expect(await store.cancelScheduled("autre", later.id, at(22 * MINUTE))).toBeNull();
      expect(await store.cancelScheduled(g, later.id, at(22 * MINUTE))).toMatchObject({ memberId: "later", status: "cancelled" });
      expect(await store.scheduledOf(g, 10)).toEqual([]);
      expect(await claim(120 * MINUTE)).toEqual([]);
    });

    test("/me forget efface les sanctions programmées traitées, pas celles qui attendent", async () => {
      const store = create();
      const g = guild();
      const base = {
        guildId: g,
        memberId: "m",
        kind: "ban" as const,
        reason: "x",
        requestedBy: "admin",
        source: "panel" as const,
        deleteDays: 0,
        requestedAt: at(0),
        startsAt: at(60 * MINUTE),
        endsAt: null,
      };
      const cancelled = await store.schedule(base);
      const waiting = await store.schedule(base);
      await store.cancelScheduled(g, cancelled.id, at(0));

      await store.forgetProcessed(g, "m");

      expect((await store.scheduledOf(g, 10)).map((item) => item.id)).toEqual([waiting.id]);
    });

    test("la file : les demandes en attente sortent dans l'ordre et disparaissent une fois traitées", async () => {
      const store = create();
      const g = guild();

      await store.enqueueCommand(g, 1, "admin-a");
      await store.enqueueCommand(g, 2, "admin-b");
      await store.enqueueBan(g, "4242", "Phaéthon : grappe de comptes", "admin-a");

      const pending = (await store.pendingCommands(10)).filter((c) => c.guildId === g);
      expect(pending.map((c) => (c.action === "ban" ? [c.memberId, c.reason, c.requestedBy] : [c.sanctionId, c.requestedBy]))).toEqual([
        [1, "admin-a"],
        [2, "admin-b"],
        ["4242", "Phaéthon : grappe de comptes", "admin-a"],
      ]);

      await store.finishCommand(pending[0]!.id, "done", at(0));
      await store.finishCommand(pending[1]!.id, "failed", at(0), "Missing Permissions");
      await store.finishCommand(pending[2]!.id, "done", at(0));
      expect((await store.pendingCommands(10)).filter((c) => c.guildId === g)).toEqual([]);
    });
  });
}

test("PostgreSQL : un administrateur ajouté à la main, puis restreint hors modération", async () => {
  const store = new PostgresSanctionStore(database);
  await pglite.exec(`INSERT INTO panel_admin (guild_id, discord_id) VALUES ('grant', '1')`);
  expect(await store.panelGrant("grant", "1")).toEqual({ manual: true, blocked: false });

  await pglite.exec(
    `INSERT INTO panel_admin_permission (guild_id, discord_id, permissions, updated_by) VALUES ('grant', '1', '{moderation}', 'x')`,
  );
  expect(await store.panelGrant("grant", "1")).toEqual({ manual: true, blocked: true });
});
