import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { AppConfig } from "@sakutina/config";

import type { HealthService } from "@/domain/health/health-service.ts";
import { createActivityHandler } from "@/http/activity-server.ts";
import { startHealthServer } from "@/http/health-server.ts";
import { TableRegistry, type TableBank } from "@/tables/table-room.ts";

const bank = {} as TableBank;
const health = { snapshot: () => ({ status: "ok" }) } as unknown as HealthService;

let withActivity: ReturnType<typeof startHealthServer>;
let withoutActivity: ReturnType<typeof startHealthServer>;

beforeAll(() => {
  const dist = mkdtempSync(join(tmpdir(), "health-dist-"));
  writeFileSync(join(dist, "index.html"), "<html>interface</html>");
  const activity = createActivityHandler({
    clientId: "app",
    clientSecret: "s",
    registry: new TableRegistry(bank, {
      betWindowMs: 1,
      turnMs: 1,
      resultMs: 1,
      deck: () => [],
      newId: () => "r",
      reactionGapMs: 0,
      launchMs: 10,
    }),
    knowsGuild: () => true,
    distDirectory: dist,
  });

  withActivity = startHealthServer({ port: 0 } as AppConfig, health, activity);
  withoutActivity = startHealthServer({ port: 0 } as AppConfig, health);
});

afterAll(() => {
  void withActivity.stop(true);
  void withoutActivity.stop(true);
});

const get = (server: ReturnType<typeof startHealthServer>, path: string, host?: string) =>
  fetch(`http://localhost:${server.port}${path}`, { headers: host ? { host } : {} });

test("Discord ouvre l'Activity avec frame_id : l'interface, quel que soit l'hôte annoncé", async () => {
  for (const host of [undefined, "activity.sakutina.isweat.xyz", "sakutina.isweat.xyz", "1566435489974845590.discordsays.com"]) {
    expect(await (await get(withActivity, "/?frame_id=1&instance_id=2", host)).text(), String(host)).toContain("interface");
  }
});

test("sans frame_id, la page d'accueil reste la page de statut du bot, même avec l'Activity", async () => {
  for (const host of [undefined, "activity.sakutina.isweat.xyz", "sakutina.isweat.xyz"]) {
    expect(await (await get(withActivity, "/", host)).json(), String(host)).toEqual({ service: "sakutina", status: "running" });
  }
});

test("la santé du bot reste servie par le bot", async () => {
  expect(await (await get(withActivity, "/api/v1/health")).json()).toEqual({ status: "ok" });
  expect((await get(withActivity, "/api/v1/ready")).status).toBe(200);
});

test("sans Activity, le bot répond comme avant", async () => {
  expect(await (await get(withoutActivity, "/")).json()).toEqual({ service: "sakutina", status: "running" });
  expect((await get(withoutActivity, "/ws")).status).toBe(404);
});
