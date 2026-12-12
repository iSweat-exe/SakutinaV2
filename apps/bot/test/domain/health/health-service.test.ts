import { expect, test } from "bun:test";

import { HealthService } from "@/domain/health/health-service.ts";

function service(ready: boolean, ping: number) {
  return new HealthService({
    environment: "test",
    isDiscordReady: () => ready,
    discordPing: () => ping,
  });
}

test("signale degraded tant que Discord est déconnecté", () => {
  const snapshot = service(false, -1).snapshot();

  expect(snapshot.status).toBe("degraded");
  expect(snapshot.discord.websocketPingMs).toBeNull();
});

test("signale ok avec le ping quand Discord est prêt", () => {
  const snapshot = service(true, 42).snapshot();

  expect(snapshot.status).toBe("ok");
  expect(snapshot.discord.websocketPingMs).toBe(42);
});

test("expose la version et le commit déployés, ou rien tant qu'ils sont inconnus", () => {
  expect(service(true, 1).snapshot()).toMatchObject({ version: null, commit: null });
  expect(
    new HealthService({
      environment: "test",
      version: "1.2.3",
      commit: "abc1234",
      isDiscordReady: () => true,
      discordPing: () => 1,
    }).snapshot(),
  ).toMatchObject({ version: "1.2.3", commit: "abc1234" });
});

test("le p95 des commandes ne garde que les plus récentes et compte les refus", () => {
  const health = service(true, 1);

  expect(health.snapshot().commands).toEqual({ samples: 0, p95Ms: null, refusedBusy: 0 });

  for (let index = 1; index <= 100; index++) {
    health.recordCommand(index);
  }

  health.recordBusyRefusal();

  expect(health.snapshot().commands).toEqual({ samples: 100, p95Ms: 95, refusedBusy: 1 });

  for (let index = 0; index < 200; index++) {
    health.recordCommand(10);
  }

  expect(health.snapshot().commands).toMatchObject({ samples: 200, p95Ms: 10 });
});
