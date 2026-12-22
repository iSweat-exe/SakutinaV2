import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import { MemoryRoleGrantStore, MemoryRoleJobStore } from "@/database/in-memory/memory-role-store.ts";
import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresRoleGrantStore, PostgresRoleJobStore } from "@/database/postgres/repositories/postgres-role-store.ts";
import { RoleGrantService, type GrantRequest } from "@/domain/roles/role-grant-service.ts";
import { JOB_STEP_CHANGES, RoleJobService, type RoleJobRequest } from "@/domain/roles/role-job-service.ts";
import { parseRoleDuration, retryDelayMs } from "@/domain/roles/role-rules.ts";
import type { RoleGrantStore, RoleJobStore } from "@/domain/roles/role-store.ts";
import type { DirectoryMember, MemberRolePort, RoleChange, RoleDirectory } from "@/domain/roles/role-types.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let client: PGlite;
let database: Database;

beforeAll(async () => {
  client = new PGlite();
  database = drizzle(client) as unknown as Database;
  await migrate(database);
}, 60_000);

afterAll(async () => {
  await client.close();
});

test("un rôle temporaire vendu par l'instance précédente pendant le déploiement est repris", async () => {
  await client.exec(
    "INSERT INTO shop_role_grant (id, guild_id, member_id, role_id, expires_at) VALUES (gen_random_uuid(), 'old', 'm', 'r', now() + interval '1 day')",
  );

  expect(await new PostgresRoleGrantStore(database).get("old", "m", "r")).toMatchObject({ source: "shop" });
});

class FakeDiscord implements MemberRolePort, RoleDirectory {
  readonly held = new Set<string>();
  readonly gone = new Set<string>();
  readonly refused = new Set<string>();
  readonly log: string[] = [];
  members: DirectoryMember[] = [];
  unsafe: "missing_role" | "unsafe_role" | null = null;

  async holds(_guild: string, member: string, role: string) {
    return this.gone.has(member) ? null : this.held.has(`${member}:${role}`);
  }

  async add(_guild: string, member: string, role: string): Promise<RoleChange> {
    if (this.refused.has(member)) return "failed";

    this.held.add(`${member}:${role}`);
    this.log.push(`+${member}:${role}`);

    return "ok";
  }

  async remove(_guild: string, member: string, role: string): Promise<RoleChange> {
    if (this.refused.has(member)) return "failed";
    if (this.gone.has(member)) return "gone";

    this.held.delete(`${member}:${role}`);
    this.log.push(`-${member}:${role}`);

    return "ok";
  }

  async problem() {
    return this.unsafe;
  }

  async roleExists() {
    return true;
  }

  async page(_guild: string, after: string | null, limit: number) {
    return this.members.filter((member) => after === null || BigInt(member.id) > BigInt(after)).slice(0, limit);
  }

  async count(_guild: string, source: string | null, bots: boolean) {
    return this.members.filter((member) => (bots || !member.bot) && (source === null || member.roleIds.includes(source))).length;
  }
}

const humans = (count: number): DirectoryMember[] =>
  Array.from({ length: count }, (_, index) => ({ id: String(1000 + index), bot: false, roleIds: [] }));

type Stores = Readonly<{ grants: RoleGrantStore; jobs: RoleJobStore }>;

const variants: [string, () => Stores][] = [
  ["mémoire", () => ({ grants: new MemoryRoleGrantStore(), jobs: new MemoryRoleJobStore() })],
  ["PostgreSQL (PGlite)", () => ({ grants: new PostgresRoleGrantStore(database), jobs: new PostgresRoleJobStore(database) })],
];

function harness(make: () => Stores) {
  const stores = make();
  const discord = new FakeDiscord();
  let now = Date.parse("2026-12-01T12:00:00Z");
  const clock = () => new Date(now);
  const grants = new RoleGrantService(stores.grants, discord, clock);
  const jobs = new RoleJobService(stores.jobs, grants, discord, clock);
  // Each test has its own server: the database variant is shared by all of them.
  const guild = `g-${crypto.randomUUID().slice(0, 12)}`;
  const give = (memberId: string, patch: Partial<GrantRequest> = {}) =>
    grants.grant({ guildId: guild, memberId, roleId: "r", durationSeconds: 3600, source: "command", reason: "test", ...patch });
  const start = (patch: Partial<RoleJobRequest> = {}) =>
    jobs.start({
      guildId: guild,
      roleId: "r",
      sourceRoleId: null,
      includeBots: false,
      durationSeconds: null,
      requestedBy: "admin",
      channelId: "c",
      ...patch,
    });
  const advance = (ms: number) => void (now += ms);

  return { stores, discord, grants, jobs, guild, give, start, advance, clock };
}

test("durées : minutes par défaut, de 1 minute à 365 jours", () => {
  expect([parseRoleDuration("30"), parseRoleDuration("2h"), parseRoleDuration("7 j")]).toEqual([1800, 7200, 604_800]);
  expect([parseRoleDuration("0m"), parseRoleDuration("366d"), parseRoleDuration("2 semaines"), parseRoleDuration("")]).toEqual([
    null,
    null,
    null,
    null,
  ]);
  expect([retryDelayMs(1), retryDelayMs(3), retryDelayMs(40)]).toEqual([60_000, 240_000, 6 * HOUR]);
});

for (const [name, make] of variants) {
  describe(`rôles temporaires — ${name}`, () => {
    test("le rôle est retiré à l'échéance, pas avant", async () => {
      const h = harness(make);
      const result = await h.give("a");

      expect(result).toMatchObject({ status: "granted", added: true });
      // Other tests of the shared database may have left their own due grants: only this one is looked at.
      await h.grants.expire();
      expect(h.discord.held.has("a:r")).toBe(true);
      h.advance(HOUR + 1);
      await h.grants.expire();
      expect(h.discord.held.has("a:r")).toBe(false);
      expect(await h.stores.grants.get(h.guild, "a", "r")).toBeNull();
    });

    test("un rôle déjà acquis pour de bon n'est jamais retiré", async () => {
      const h = harness(make);
      h.discord.held.add("a:r");

      expect(await h.give("a")).toEqual({ status: "already_permanent" });
      h.advance(2 * HOUR);
      await h.grants.expire();
      expect(h.discord.held.has("a:r")).toBe(true);
    });

    test("un don permanent annule l'échéance ; un refus de Discord ne laisse aucune trace", async () => {
      const h = harness(make);
      await h.give("a");
      expect(await h.give("a", { durationSeconds: null })).toEqual({ status: "granted", expiresAt: null, added: false });
      expect(await h.stores.grants.get(h.guild, "a", "r")).toBeNull();

      h.discord.refused.add("b");
      expect(await h.give("b")).toEqual({ status: "failed" });
      expect(await h.stores.grants.get(h.guild, "b", "r")).toBeNull();
    });

    test("set remplace l'échéance, extend garde la plus tardive, stack ajoute le temps", async () => {
      const h = harness(make);
      const end = async () => (await h.stores.grants.get(h.guild, "a", "r"))!.expiresAt.getTime() - h.clock().getTime();

      await h.give("a", { durationSeconds: 7200, source: "shop" });
      await h.give("a", { durationSeconds: 3600, source: "mass", timing: "extend" });
      expect(await end()).toBe(2 * HOUR);
      expect((await h.stores.grants.get(h.guild, "a", "r"))!.source).toBe("shop");
      await h.give("a", { durationSeconds: 3600, timing: "stack" });
      expect(await end()).toBe(3 * HOUR);
      await h.give("a", { durationSeconds: 600 });
      expect(await end()).toBe(600_000);
    });

    test("un retrait refusé recule sans bloquer la file, puis est abandonné après 30 jours", async () => {
      const h = harness(make);
      await h.give("a", { durationSeconds: 60 });
      await h.give("b", { durationSeconds: 120 });
      h.discord.refused.add("a");
      h.advance(10 * 60_000);

      await h.grants.expire();
      expect(h.discord.held.has("b:r")).toBe(false);
      const waiting = (await h.stores.grants.get(h.guild, "a", "r"))!;
      expect(waiting.attempts).toBe(1);
      expect(waiting.nextAttemptAt.getTime()).toBeGreaterThan(h.clock().getTime());

      h.advance(31 * DAY);
      await h.grants.expire();
      expect(await h.stores.grants.get(h.guild, "a", "r")).toBeNull();
    });

    test("départ du membre, rôle retiré à la main : l'échéance disparaît", async () => {
      const h = harness(make);
      await h.give("a");
      await h.give("b");
      await h.give("d");

      await h.grants.memberLeft(h.guild, "a");
      // Still held according to Discord (given back meanwhile): kept.
      await h.grants.rolesRemoved(h.guild, "d", ["r"]);
      h.discord.held.delete("b:r");
      await h.grants.rolesRemoved(h.guild, "b", ["r"]);

      expect((await h.grants.pending(h.guild, 10)).grants.map((grant) => grant.memberId)).toEqual(["d"]);
    });

    test("réponse de Discord perdue : si le rôle est bien là, son échéance est gardée", async () => {
      const h = harness(make);
      h.discord.add = async (_guild, member, role) => {
        h.discord.held.add(`${member}:${role}`);
        return "failed";
      };

      expect((await h.give("a")).status).toBe("granted");
      expect(await h.stores.grants.get(h.guild, "a", "r")).not.toBeNull();
    });

    test("/me forget : un rôle que Discord refuse de retirer garde son échéance", async () => {
      const h = harness(make);
      await h.give("a", { source: "shop" });
      h.discord.refused.add("a");

      await h.grants.forget(h.guild, "a");

      expect(await h.stores.grants.get(h.guild, "a", "r")).not.toBeNull();
    });

    test("/me forget : ce que le membre a choisi est retiré, ce que le staff a donné expire à son heure", async () => {
      const h = harness(make);
      await h.give("a", { roleId: "choisi", source: "menu" });
      await h.give("a", { roleId: "staff", source: "command" });

      await h.grants.forget(h.guild, "a");

      expect(h.discord.held.has("a:choisi")).toBe(false);
      expect(h.discord.held.has("a:staff")).toBe(true);
      expect((await h.grants.ofMember(h.guild, "a")).map((grant) => grant.roleId)).toEqual(["staff"]);
    });
  });

  describe(`attribution de masse — ${name}`, () => {
    test("une seule à la fois par serveur, avancée par tranches bornées et reprise après un redémarrage", async () => {
      const h = harness(make);
      h.discord.members = [...humans(30), { id: "5000", bot: true, roleIds: [] }];
      h.discord.held.add("1000:r");
      h.discord.members[0] = { id: "1000", bot: false, roleIds: ["r"] };

      const job = (await h.start())!;
      expect(job.total).toBe(30);
      expect(await h.start()).toBeNull();

      const first = await h.jobs.step(job);
      expect(first.status).toBe("running");
      expect(first.added).toBe(JOB_STEP_CHANGES);
      expect(first.skipped).toBe(1);

      // A new process: nothing but the stored row.
      const restarted = new RoleJobService(h.stores.jobs, h.grants, h.discord, h.clock);
      const done = await restarted.step(first);

      expect(done).toMatchObject({ status: "done", processed: 30, added: 29, skipped: 1, failed: 0, cursor: null });
      expect(h.discord.log).toHaveLength(29);
      expect(h.discord.held.has("5000:r")).toBe(false);
    });

    test("seuls ceux qui ont le rôle de départ, les bots sur demande, pour un temps", async () => {
      const h = harness(make);
      h.discord.members = [
        { id: "1", bot: false, roleIds: ["source"] },
        { id: "2", bot: false, roleIds: [] },
        { id: "3", bot: true, roleIds: ["source"] },
      ];

      const done = await h.jobs.step((await h.start({ sourceRoleId: "source", includeBots: true, durationSeconds: 3600 }))!);

      expect(done).toMatchObject({ status: "done", total: 2, added: 2 });
      expect((await h.grants.pending(h.guild, 10)).grants.map((grant) => `${grant.memberId}:${grant.source}`).sort()).toEqual([
        "1:mass",
        "3:mass",
      ]);
    });

    test("annulation, rôle devenu dangereux, refus répétés : l'opération s'arrête", async () => {
      const h = harness(make);
      h.discord.members = humans(40);

      const job = (await h.start())!;
      expect((await h.jobs.cancel(h.guild))?.status).toBe("cancelled");
      expect((await h.jobs.step(job)).status).toBe("cancelled");
      expect(h.discord.log).toHaveLength(0);

      h.discord.unsafe = "unsafe_role";
      expect(await h.jobs.step((await h.start())!)).toMatchObject({ status: "failed", failure: "unsafe_role" });

      h.discord.unsafe = null;
      h.discord.members.forEach((member) => h.discord.refused.add(member.id));
      expect(await h.jobs.step((await h.start())!)).toMatchObject({ status: "failed", failure: "discord", failed: 20 });
    });

    test("les opérations terminées sont effacées après 7 jours", async () => {
      const h = harness(make);
      const job = (await h.start())!;
      await h.jobs.cancel(h.guild);

      await h.jobs.purge(h.clock());
      expect(await h.jobs.get(job.id)).not.toBeNull();
      h.advance(8 * DAY);
      await h.jobs.purge(h.clock());
      expect(await h.jobs.get(job.id)).toBeNull();
    });
  });
}
