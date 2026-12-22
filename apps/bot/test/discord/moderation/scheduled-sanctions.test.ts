import { expect, test } from "bun:test";
import { PermissionFlagsBits } from "discord.js";

import { MemoryAuditLog } from "@/database/in-memory/memory-audit-log.ts";
import { MemorySanctionStore } from "@/database/in-memory/memory-sanction-store.ts";
import { createScheduledSanctionRunner } from "@/discord/moderation/scheduled-sanctions.ts";
import type { GuildService } from "@/domain/guilds/guild-service.ts";
import { SanctionService } from "@/domain/moderation/sanction-service.ts";
import type { NewScheduledSanction } from "@/domain/moderation/sanction-store.ts";

const GUILD = "g";
const START = Date.UTC(2026, 11, 21, 12);
const HOUR = 3_600_000;

type Failures = { timeout?: number | "unavailable"; ban?: number; unban?: number };

function scene(
  options: {
    fail?: Failures;
    targetPosition?: number;
    actorIsAdmin?: boolean;
    noTarget?: boolean;
    noGuild?: boolean;
    banReason?: string | null;
  } = {},
) {
  let now = START;
  const calls = { timeouts: [] as number[], bans: [] as string[], unbans: [] as string[], dms: 0 };
  const failure = (code: number | "unavailable" | undefined) => {
    if (code === undefined) return;
    throw Object.assign(new Error("Discord"), typeof code === "number" ? { code } : {});
  };
  const person = (id: string, position: number, admin: boolean) => {
    const guild = { ownerId: "owner" };

    return {
      id,
      guild,
      user: {
        id,
        username: id,
        createDM: async () => ({ send: async () => void (calls.dms += 1) }),
      },
      roles: { highest: { position }, cache: new Map<string, unknown>() },
      permissions: { has: (flag: bigint) => admin && flag === PermissionFlagsBits.Administrator },
      bannable: true,
      moderatable: true,
      timeout: async (ms: number) => {
        failure(options.fail?.timeout);
        calls.timeouts.push(ms);
      },
    };
  };
  const members = new Map([["admin", person("admin", 10, options.actorIsAdmin ?? true)]]);

  if (!options.noTarget) members.set("target", person("target", options.targetPosition ?? 1, false));

  const guild = {
    id: GUILD,
    name: "Uwu",
    ownerId: "owner",
    available: true,
    members: {
      fetch: async (id: string) => {
        const found = members.get(id);

        if (!found) throw Object.assign(new Error("Unknown Member"), { code: 10_007 });

        return found;
      },
      ban: async (id: string) => {
        failure(options.fail?.ban);
        calls.bans.push(id);
      },
    },
    bans: {
      fetch: async () => ({ reason: options.banReason === undefined ? "admin : raid" : options.banReason }),
      remove: async (id: string) => {
        failure(options.fail?.unban);
        calls.unbans.push(id);
      },
    },
  };
  const client = {
    user: { id: "bot" },
    guilds: { cache: new Map(options.noGuild ? [] : [[GUILD, guild]]) },
    users: { fetch: async () => Promise.reject(new Error("Unknown User")) },
  } as never;
  const guildService = { settings: async () => ({ adminRoleIds: [], moderatorRoleIds: [] }) } as unknown as GuildService;
  const store = new MemorySanctionStore();
  const clock = () => new Date(now);
  const sanctionService = new SanctionService(store, clock);
  const auditLog = new MemoryAuditLog();
  const run = createScheduledSanctionRunner({ client, sanctionService, guildService, auditLog, clock });
  const schedule = (over: Partial<NewScheduledSanction> = {}) =>
    store.schedule({
      guildId: GUILD,
      memberId: "target",
      kind: "mute",
      reason: "raid",
      requestedBy: "admin",
      source: "command",
      deleteDays: 0,
      requestedAt: new Date(START),
      startsAt: new Date(START),
      endsAt: new Date(START + HOUR),
      ...over,
    });
  const advance = (ms: number) => void (now += ms);
  const audits = async () => (await auditLog.listForGuild(GUILD, 10)).map((e) => [e.action, e.actorId, e.metadata.result]);

  return { run, store, sanctionService, schedule, advance, audits, calls };
}

test("un mute programmé est appliqué à son heure ; un bot en retard garde la fin prévue", async () => {
  const { run, store, schedule, advance, audits, calls } = scene();
  await schedule({ startsAt: new Date(START + 10 * 60_000), endsAt: new Date(START + 70 * 60_000) });

  await run();
  expect(calls.timeouts).toEqual([]);

  advance(40 * 60_000);
  await run();

  expect(calls.timeouts).toEqual([30 * 60_000]);
  expect(calls.dms).toBe(1);
  expect(store.scheduled[0]?.status).toBe("done");
  expect(store.sanctions[0]).toMatchObject({ kind: "mute", moderatorId: "admin", endsAt: new Date(START + 70 * 60_000) });
  expect(await audits()).toEqual([["moderation.timeout", "admin", "ok"]]);
});

test("une sanction dont la fin est passée est ignorée, avec la raison", async () => {
  const { run, store, schedule, advance, audits, calls } = scene();
  await schedule();
  advance(2 * HOUR);

  await run();

  expect(calls.timeouts).toEqual([]);
  expect(store.scheduled[0]).toMatchObject({ status: "skipped", error: "expired" });
  expect(await audits()).toEqual([["moderation.timeout", "admin", "skipped:expired"]]);
});

test("un bannissement temporaire est posé puis levé à l'échéance, même après un redémarrage", async () => {
  const { run, store, schedule, advance, audits, calls } = scene();
  await schedule({ kind: "ban" });

  await run();
  expect(calls.bans).toEqual(["target"]);
  expect(store.sanctions[0]).toMatchObject({ kind: "ban", endsAt: new Date(START + HOUR), revokedAt: null });

  advance(HOUR + 1_000);
  await run();

  expect(calls.unbans).toEqual(["target"]);
  expect(store.sanctions[0]?.revokedBy).toBe("sakutina");
  expect((await audits()).find(([action]) => action === "moderation.unban")).toEqual(["moderation.unban", null, "ok"]);
});

test("les rôles sont revérifiés à l'application : demandeur rétrogradé, cible devenue plus haute", async () => {
  const demoted = scene({ actorIsAdmin: false });
  await demoted.schedule({ kind: "ban" });
  await demoted.run();
  expect(demoted.calls.bans).toEqual([]);
  expect(demoted.store.scheduled[0]).toMatchObject({ status: "failed", error: "requester" });

  const higher = scene({ targetPosition: 20 });
  await higher.schedule();
  await higher.run();
  expect(higher.calls.timeouts).toEqual([]);
  expect(higher.store.scheduled[0]).toMatchObject({ status: "failed", error: "position" });
});

test("un membre parti ne peut pas être rendu muet ; il peut être banni", async () => {
  const gone = scene({ noTarget: true });
  await gone.schedule();
  await gone.run();
  expect(gone.store.scheduled[0]).toMatchObject({ status: "failed", error: "not-member" });

  const banned = scene({ noTarget: true });
  await banned.schedule({ kind: "ban", endsAt: null });
  await banned.run();
  expect(banned.calls.bans).toEqual(["target"]);
  expect(banned.store.sanctions[0]?.endsAt).toBeNull();
});

test("une panne passagère est réessayée avec un délai croissant, un refus définitif ne l'est pas", async () => {
  const flaky = scene({ fail: { timeout: "unavailable" } });
  await flaky.schedule({ endsAt: new Date(START + 24 * HOUR) });
  await flaky.run();
  expect(flaky.store.scheduled[0]).toMatchObject({ status: "pending", attempts: 1, nextAttemptAt: new Date(START + 60_000) });

  for (const wait of [1, 5, 15, 60, 60]) {
    flaky.advance(wait * 60_000);
    await flaky.run();
  }

  expect(flaky.store.scheduled[0]).toMatchObject({ status: "failed", attempts: 6, error: "unreachable" });

  const refused = scene({ fail: { timeout: 50_013 } });
  await refused.schedule();
  await refused.run();
  expect(refused.store.scheduled[0]).toMatchObject({ status: "failed", attempts: 1, error: "discord" });
});

test("un débannissement qui échoue est repoussé et réessayé ; un bannissement déjà levé est clos", async () => {
  const stuck = scene({ fail: { unban: 50_013 } });
  await stuck.sanctionService.recordBan(GUILD, "target", "admin", "raid", new Date(START - 1));
  await stuck.run();
  expect(stuck.store.sanctions[0]?.revokedAt).toBeNull();
  expect(await stuck.store.expiredBans(new Date(START + 30_000), 10)).toEqual([]);
  expect(await stuck.store.expiredBans(new Date(START + 61_000), 10)).toMatchObject([{ attempts: 1 }]);

  const already = scene({ fail: { unban: 10_026 } });
  await already.sanctionService.recordBan(GUILD, "target", "admin", "raid", new Date(START - 1));
  await already.run();
  expect(already.store.sanctions[0]?.revokedAt).not.toBeNull();
});

test("un bannissement reposé par quelqu'un d'autre n'est jamais levé : il devient permanent", async () => {
  for (const banReason of ["Vraiment banni", null]) {
    const { run, store, sanctionService, audits, calls } = scene({ banReason });
    await sanctionService.recordBan(GUILD, "target", "admin", "raid", new Date(START - 1));

    await run();

    expect(calls.unbans).toEqual([]);
    expect(store.sanctions[0]).toMatchObject({ endsAt: null, moderatorId: null, revokedAt: null, reason: banReason ?? "—" });
    expect(await audits()).toEqual([["moderation.unban", null, "skipped"]]);
  }
});

test("un tempban relancé avec un autre motif est levé à sa nouvelle échéance, même si Discord garde l'ancien motif", async () => {
  const { run, store, sanctionService, advance, calls } = scene({ banReason: "admin : raid" });
  await sanctionService.recordBan(GUILD, "target", "admin", "raid", new Date(START + HOUR));
  await sanctionService.recordBan(GUILD, "target", "admin", "récidive", new Date(START + 2 * HOUR));

  // The replaced sanction is older than the retention period, but the member is still banned: its reason is kept.
  await store.purgeClosedBefore(new Date(START + 1000 * HOUR));
  advance(3 * HOUR);
  await run();

  expect(calls.unbans).toEqual(["target"]);
});

test("une demande du panneau revérifie que son auteur gère toujours le serveur", async () => {
  const revoked = scene({ actorIsAdmin: false });
  await revoked.schedule({ kind: "ban", source: "panel" });
  await revoked.run();
  expect(revoked.calls.bans).toEqual([]);
  expect(revoked.store.scheduled[0]).toMatchObject({ status: "failed", error: "requester" });

  const restricted = scene();
  restricted.store.blockedAdmins.add(`${GUILD}:admin`);
  await restricted.schedule({ kind: "ban", source: "panel" });
  await restricted.run();
  expect(restricted.calls.bans).toEqual([]);

  const manual = scene();
  manual.store.panelAdmins.add(`${GUILD}:elsewhere`);
  await manual.schedule({ kind: "ban", source: "panel", requestedBy: "elsewhere" });
  await manual.run();
  expect(manual.calls.bans).toEqual(["target"]);
});

test("une sanction annulée pendant qu'elle s'applique n'est pas reprise", async () => {
  const { run, store, sanctionService, schedule } = scene({ fail: { timeout: "unavailable" } });
  await schedule();
  const [claimed] = await sanctionService.claimDue(1);
  await sanctionService.cancelScheduledBy(GUILD, "admin");
  await sanctionService.retryScheduled(claimed!.id, new Date(START), "x");
  await run();

  expect(store.scheduled[0]?.status).toBe("cancelled");
});
