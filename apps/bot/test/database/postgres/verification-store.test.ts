import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/database/postgres/connection.ts";
import { migrate } from "@/database/postgres/migrate.ts";
import { PostgresVerificationStore } from "@/database/postgres/repositories/postgres-verification-store.ts";
import { VerificationService, type Submission } from "@/domain/verification/verification-service.ts";

const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const CLIENT = { timezone: "Europe/Paris", language: "fr", platform: "Linux", screen: "1920x1080x24", cores: 8 };
const PANEL = "https://panel.test";
let client: PGlite;
let service: VerificationService;
let store: PostgresVerificationStore;
let now = new Date("2026-12-21T12:00:00Z");

beforeAll(async () => {
  client = new PGlite();
  const db = drizzle(client) as unknown as Database;
  await migrate(db);
  store = new PostgresVerificationStore(db);
  service = new VerificationService(store, "sel", () => now);
});

afterAll(async () => {
  await client.close();
});

const submission = (token: string, ip = "203.0.113.7"): Submission => ({ token, ip, userAgent: BROWSER, country: "FR", client: CLIENT });
const tokenOf = (url: string) => url.slice(`${PANEL}/verify/`.length);

async function newGate(guildId = "g1") {
  return service.createGate({ guildId, channelId: "c1", roleId: "r1", title: "Vérification", buttonLabel: "Vérifier", createdBy: "admin" });
}

test("un portail se crée, se retrouve et se coupe", async () => {
  const gate = await newGate();
  await service.setGateMessage(gate.id, "m1");

  expect(await service.gate(gate.id)).toMatchObject({ messageId: "m1", enabled: true, roleId: "r1" });
  expect((await service.gates("g1")).map((g) => g.id)).toContain(gate.id);
  expect(await service.gates("autre")).toHaveLength(0);

  await service.setGateEnabled(gate.id, false);
  expect((await service.gate(gate.id))?.enabled).toBe(false);
});

test("la base ne garde que l'empreinte du jeton, et le lien ne sert qu'une fois", async () => {
  const gate = await newGate();
  const issued = await service.issueLink(gate, "u-once", PANEL);

  if (!issued.ok) {
    throw new Error("link refused");
  }

  const token = tokenOf(issued.url);
  const { rows } = await client.query<{ token_hash: string }>("SELECT token_hash FROM verification_link WHERE user_id = 'u-once'");

  expect(rows[0]?.token_hash).not.toBe(token);
  expect(JSON.stringify(rows)).not.toContain(token);

  const results = await Promise.all([service.complete(submission(token)), service.complete(submission(token))]);

  expect(results.filter((r) => r !== null)).toHaveLength(1);
});

test("la limite de 5 liens par 10 minutes tient, même pour des demandes simultanées", async () => {
  const gate = await newGate();
  const results = await Promise.all(Array.from({ length: 8 }, () => service.issueLink(gate, "u-limit", PANEL)));

  expect(results.filter((r) => r.ok)).toHaveLength(5);
});

test("une vérification enregistre l'IP hachée et rien de lisible", async () => {
  const gate = await newGate();
  const issued = await service.issueLink(gate, "u-proof", PANEL);

  if (!issued.ok) {
    throw new Error("link refused");
  }

  await service.complete(submission(tokenOf(issued.url), "198.51.100.77"));
  const { rows } = await client.query<Record<string, unknown>>("SELECT * FROM verification_record WHERE user_id = 'u-proof'");

  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows[0])).not.toContain("198.51.100.77");
  expect(rows[0]).toMatchObject({ country: "FR", user_agent: BROWSER, risk_score: 0 });
});

test("les faits suivent l'IP : un autre compte sur la même connexion hérite du risque, jusqu'à révision", async () => {
  const gate = await newGate();
  const verify = async (userId: string, ip: string) => {
    const issued = await service.issueLink(gate, userId, PANEL);

    if (!issued.ok) {
      throw new Error("link refused");
    }

    return service.complete(submission(tokenOf(issued.url), ip));
  };

  await verify("raider", "192.0.2.50");
  await service.report("serveur-a", "raider", "raid");
  await service.report("serveur-b", "raider", "nuke");
  expect(await service.report("serveur-a", "raider", "raid")).toBe(false);

  const sameIp = await verify("copain", "192.0.2.50");
  const otherIp = await verify("etranger", "192.0.2.99");

  expect(sameIp?.alert).toBe(true);
  expect(sameIp?.assessment.reasons.map((r) => r.code)).toEqual(expect.arrayContaining(["raid", "nuke"]));
  // Même navigateur de test pour tous : seul ce signal faible reste, jamais les faits du raider.
  expect(otherIp?.assessment.reasons.map((r) => r.code)).not.toContain("raid");
  expect(otherIp?.alert).toBe(false);

  expect(await service.revoke("raider", "owner")).toBe(2);
  const revised = await verify("copain2", "192.0.2.50");

  expect(revised?.assessment.reasons.map((r) => r.code)).not.toContain("raid");
  expect(revised?.alert).toBe(false);
});

test("la purge efface preuves, faits et liens de plus d'un an", async () => {
  const before = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM verification_record")).rows[0]!.n;
  expect(before).toBeGreaterThan(0);

  now = new Date(now.getTime() + 366 * 86_400_000);
  const removed = await service.purge();

  expect(removed).toBe(before);
  expect((await client.query<{ n: number }>("SELECT count(*)::int AS n FROM verification_record")).rows[0]?.n).toBe(0);
  expect((await client.query<{ n: number }>("SELECT count(*)::int AS n FROM risk_signal")).rows[0]?.n).toBe(0);
});
