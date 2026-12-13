import { expect, test } from "bun:test";

import { MemoryTelemetryStore } from "@/database/in-memory/memory-telemetry-store.ts";
import { StaffAlerts, type StaffAlert } from "@/domain/telemetry/staff-alerts.ts";
import { describeError, TelemetryService } from "@/domain/telemetry/telemetry-service.ts";

const NOW = new Date("2026-12-12T10:00:30Z");
const health = { pingMs: 42, memoryMb: 120 };

function setup() {
  const store = new MemoryTelemetryStore();

  return { store, service: new TelemetryService(store, () => NOW) };
}

test("une erreur est décrite sans identifiant Discord, sur une ligne et en 200 caractères au plus", () => {
  expect(describeError(new Error("Unknown Message 123456789012345678\n  in   channel"))).toBe("Unknown Message <id> in channel");
  expect(describeError(new Error("x".repeat(500)))).toHaveLength(200);
  expect(describeError(new Error(""))).toBe("Unknown error");
});

test("la même erreur remontée à deux niveaux n'est comptée qu'une fois", async () => {
  const { store, service } = setup();
  const error = new Error("boom");

  service.recordError("command", "economy balance", error, "g1");
  service.recordError("event", "interactionCreate", error);
  await service.flush(health);

  expect(store.errors).toHaveLength(1);
  expect(store.errors[0]).toMatchObject({ source: "command", name: "economy balance", guildId: "g1", message: "boom" });
});

test("les usages des commandes s'additionnent, et une commande déclarée jamais utilisée apparaît à zéro", async () => {
  const { store, service } = setup();

  service.declareCommands(["economy balance", "bot ping"]);
  service.commandFinished("economy balance", 100, true);
  service.commandFinished("economy balance", 300, false);
  await service.flush(health);

  expect(store.commandStats.get("2026-12-12|economy balance")).toEqual({ ok: 1, failed: 1, totalMs: 400 });
  expect(store.commandStats.get("2026-12-12|bot ping")).toEqual({ ok: 0, failed: 0, totalMs: 0 });
});

test("le battement est écrit à la minute entière", async () => {
  const { store, service } = setup();

  await service.flush(health);

  expect(store.heartbeats).toEqual([{ minute: new Date("2026-12-12T10:00:00Z"), pingMs: 42, memoryMb: 120 }]);
});

test("une tâche notée garde sa durée ; un échec est relancé et compté comme erreur", async () => {
  const { store, service } = setup();

  await service.job("market quote", 600_000, async () => undefined);
  await expect(
    service.job("bank interest", 1_800_000, async () => {
      throw new Error("db down");
    }),
  ).rejects.toThrow("db down");
  await service.flush(health);

  expect(store.jobs.get("market quote")).toMatchObject({ ok: true, runs: 1, failures: 0, intervalSeconds: 600 });
  expect(store.jobs.get("bank interest")).toMatchObject({ ok: false, runs: 1, failures: 1, error: "db down" });
  expect(store.errors.map((row) => [row.source, row.name])).toEqual([["job", "bank interest"]]);
});

test("une écriture qui échoue ne lève rien et garde les compteurs pour la minute suivante", async () => {
  const store = new MemoryTelemetryStore();
  const service = new TelemetryService(store, () => NOW);
  let broken = true;
  const original = store.addCommandStats.bind(store);

  store.addCommandStats = async (day, deltas) => {
    if (broken) {
      throw new Error("write failed");
    }

    await original(day, deltas);
  };
  service.commandFinished("bot ping", 10, true);
  await service.flush(health);
  expect(store.commandStats.size).toBe(0);

  broken = false;
  service.commandFinished("bot ping", 10, true);
  await service.flush(health);

  expect(store.commandStats.get("2026-12-12|bot ping")).toEqual({ ok: 2, failed: 0, totalMs: 20 });
});

test("les shards sont écrits avec le battement de cœur, et jamais vides", async () => {
  const { store, service } = setup();
  const shard = { shardId: 0, status: "ready", pingMs: 40, guilds: 12, members: 3400, disconnects: 0, readyAt: NOW } as const;

  await service.flush({ ...health, shards: [] });
  expect(store.shards).toEqual([]);

  await service.flush({ ...health, shards: [shard] });
  expect(store.shards).toEqual([shard]);
});

test("un shard qui reste indisponible est signalé à l'équipe à travers les battements de cœur", async () => {
  let now = new Date("2026-12-13T10:00:00Z");
  const sent: StaffAlert[] = [];
  const alerts = new StaffAlerts(() => now);

  alerts.attach(async (alert) => void sent.push(alert));

  const service = new TelemetryService(new MemoryTelemetryStore(), () => now, alerts);
  const down = { shardId: 1, status: "disconnected", pingMs: null, guilds: 3, members: 9, disconnects: 2, readyAt: null } as const;

  for (let minute = 0; minute < 4; minute += 1) {
    await service.flush({ ...health, shards: [down] });
    now = new Date(now.getTime() + 60_000);
  }

  expect(sent).toEqual([{ kind: "shard", shardId: 1, status: "disconnected", minutes: 3 }]);
});
