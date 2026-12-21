import { PGlite } from "@electric-sql/pglite";
import { afterAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresLeaseStore } from "@/database/postgres/repositories/postgres-lease-store.ts";
import { InstanceLease } from "@/domain/instance/instance-lease.ts";

const pglite = new PGlite();
const database = drizzle(pglite) as unknown as Database;
await migrate(database);
afterAll(async () => {
  await pglite.close();
});

const store = new PostgresLeaseStore(database);
const fast = { ttlMs: 200, renewMs: 20, retryMs: 10 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const lost: string[] = [];
const instance = (name: string, holder: string) => new InstanceLease(store, name, () => lost.push(holder), { ...fast, holder });

test("la nouvelle instance attend que l'ancienne rende la place", async () => {
  const old = instance("release", "old");
  const next = instance("release", "next");
  expect(await old.acquire()).toBe(true);
  let taken = false;
  const waiting = next.acquire().then((result) => {
    taken = result;
  });

  // Longer than the lease: the heartbeat keeps it.
  await sleep(300);
  expect(taken).toBe(false);
  expect(next.held).toBe(false);

  await old.release();
  await waiting;

  expect(taken).toBe(true);
  expect(next.held).toBe(true);
  expect(old.held).toBe(false);
  await next.release();
});

test("une instance disparue est remplacée à l'expiration de sa place", async () => {
  await store.acquire("crash", "dead", 100);
  const next = instance("crash", "next");

  expect(await next.acquire()).toBe(true);
  await next.release();
});

test("une instance dont la place est reprise le signale", async () => {
  const old = instance("takeover", "victim");
  await old.acquire();
  await pglite.query(`UPDATE bot_instance_lease SET holder = 'thief', expires_at = now() + interval '1 minute' WHERE name = 'takeover'`);
  await sleep(100);

  expect(lost).toEqual(["victim"]);
  expect(old.held).toBe(false);
  await old.release();
});

test("arrêtée pendant qu'elle attend, une instance renonce", async () => {
  await store.acquire("stop", "other", 60_000);
  const next = instance("stop", "next");
  const waiting = next.acquire();
  await sleep(30);
  await next.release();

  expect(await waiting).toBe(false);
});
