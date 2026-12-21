import { expect, test } from "bun:test";

import { MemoryVerificationStore } from "@/database/in-memory/memory-verification-store.ts";
import { VerificationService, type Submission } from "@/domain/verification/verification-service.ts";

const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const CLIENT = { timezone: "Europe/Paris", language: "fr", platform: "Linux", screen: "1920x1080x24", cores: 8 };
const PANEL = "https://panel.test";

function setup(salt: string | null = "sel") {
  let now = new Date("2026-12-21T12:00:00Z");
  const store = new MemoryVerificationStore();
  const service = new VerificationService(store, salt, () => now);

  return {
    store,
    service,
    advance: (ms: number) => void (now = new Date(now.getTime() + ms)),
    gate: () =>
      service.createGate({
        guildId: "g1",
        channelId: "c1",
        roleId: "r1",
        title: "Vérification",
        buttonLabel: "Vérifier",
        createdBy: "admin",
      }),
  };
}

const tokenOf = (url: string) => url.slice(`${PANEL}/verify/`.length);
const submission = (token: string, over: Partial<Submission> = {}): Submission => ({
  token,
  ip: "203.0.113.7",
  userAgent: BROWSER,
  country: "FR",
  client: CLIENT,
  ...over,
});

async function link(env: ReturnType<typeof setup>, userId: string) {
  const gate = await env.gate();
  const issued = await env.service.issueLink(gate, userId, PANEL);

  if (!issued.ok) {
    throw new Error("link refused");
  }

  return { gate, token: tokenOf(issued.url) };
}

test("un lien est valable une fois, 10 minutes, pour son membre et son portail", async () => {
  const env = setup();
  const { gate, token } = await link(env, "u1");

  expect(await env.service.inspect(token)).toMatchObject({ gate: { id: gate.id }, userId: "u1" });

  const first = await env.service.complete(submission(token));
  expect(first).toMatchObject({ userId: "u1", alert: false });
  expect(first?.assessment.score).toBe(0);

  // Usage unique : le même lien, rejoué ou lancé depuis un second onglet, ne passe plus.
  expect(await env.service.complete(submission(token))).toBeNull();
  expect(await env.service.inspect(token)).toBeNull();
});

test("un lien expiré ou inconnu n'ouvre rien", async () => {
  const env = setup();
  const { token } = await link(env, "u1");

  env.advance(10 * 60_000 + 1);
  expect(await env.service.inspect(token)).toBeNull();
  expect(await env.service.complete(submission(token))).toBeNull();
  expect(await env.service.complete(submission("inconnu"))).toBeNull();
});

test("un portail coupé par le personnel ferme ses liens", async () => {
  const env = setup();
  const { gate, token } = await link(env, "u1");

  await env.service.setGateEnabled(gate.id, false);

  expect(await env.service.inspect(token)).toBeNull();
  expect(await env.service.complete(submission(token))).toBeNull();
});

test("un membre ne peut demander que 5 liens par 10 minutes, puis il peut de nouveau", async () => {
  const env = setup();
  const gate = await env.gate();

  for (let i = 0; i < 5; i += 1) {
    expect((await env.service.issueLink(gate, "u1", PANEL)).ok).toBe(true);
  }

  expect(await env.service.issueLink(gate, "u1", PANEL)).toEqual({ ok: false, reason: "limited" });
  expect((await env.service.issueLink(gate, "u2", PANEL)).ok).toBe(true);

  env.advance(10 * 60_000 + 1);
  expect((await env.service.issueLink(gate, "u1", PANEL)).ok).toBe(true);
});

test("sans sel secret, rien n'est émis ni gardé", async () => {
  const env = setup(null);
  const { token } = await link(env, "u1");

  expect(env.service.available).toBe(false);
  expect(await env.service.complete(submission(token))).toBeNull();
  expect(await env.store.recentRecords("g1", 10)).toHaveLength(0);
  expect(env.service.tooManyAttempts("203.0.113.7")).toBe(true);
});

test("la preuve garde l'IP et l'empreinte hachées, jamais en clair", async () => {
  const env = setup();
  const { token } = await link(env, "u1");
  await env.service.complete(submission(token));

  const [record] = await env.store.recentRecords("g1", 10);

  expect(record).toBeDefined();
  expect(JSON.stringify(record)).not.toContain("203.0.113.7");
  expect(record?.ipHash).toMatch(/^[0-9a-f]{64}$/);
  expect(record?.userAgent).toBe(BROWSER);
  expect(record?.country).toBe("FR");
});

test("un compte qui a participé à des raids sur deux serveurs alerte le personnel, même depuis une autre IP", async () => {
  const env = setup();
  await env.service.report("g-x", "u1", "raid");
  await env.service.report("g-y", "u1", "raid");
  const { token } = await link(env, "u1");

  const verified = await env.service.complete(submission(token, { ip: "198.51.100.9" }));

  expect(verified?.alert).toBe(true);
  expect(verified?.assessment.reasons).toEqual([{ code: "raid", count: 2 }]);
});

test("l'IP d'un compte à risque suit les autres comptes qui s'en servent", async () => {
  const env = setup();
  // Le compte u1 s'est vérifié depuis cette IP, puis a été pris à raider sur deux serveurs.
  const first = await link(env, "u1");
  await env.service.complete(submission(first.token));
  await env.service.report("g-x", "u1", "raid");
  await env.service.report("g-y", "u1", "nuke");

  const second = await link(env, "u2");
  const verified = await env.service.complete(submission(second.token));

  expect(verified?.alert).toBe(true);
  expect(verified?.assessment.reasons.map((r) => r.code)).toContain("raid");
  expect(verified?.assessment.reasons.map((r) => r.code)).toContain("nuke");
});

test("un fait n'est compté qu'une fois par serveur, compte et nature", async () => {
  const env = setup();

  expect(await env.service.report("g", "u1", "ban")).toBe(true);
  expect(await env.service.report("g", "u1", "ban")).toBe(false);
  expect(await env.service.report("g", "u1", "raid")).toBe(true);
});

test("la révision d'un propriétaire du bot annule les faits d'un compte", async () => {
  const env = setup();
  await env.service.report("g-x", "u1", "raid");
  await env.service.report("g-y", "u1", "raid");

  expect(await env.service.revoke("u1", "owner")).toBe(2);

  const { token } = await link(env, "u1");
  expect((await env.service.complete(submission(token)))?.assessment.score).toBe(0);
});

test("trop de tentatives depuis une même IP sont refusées, puis la fenêtre se vide", () => {
  const env = setup();

  for (let i = 0; i < 10; i += 1) {
    expect(env.service.tooManyAttempts("203.0.113.7")).toBe(false);
  }

  expect(env.service.tooManyAttempts("203.0.113.7")).toBe(true);
  expect(env.service.tooManyAttempts("203.0.113.8")).toBe(false);

  env.advance(10 * 60_000 + 1);
  expect(env.service.tooManyAttempts("203.0.113.7")).toBe(false);
});

test("la purge efface les preuves d'un an et plus, pas les récentes", async () => {
  const env = setup();
  const { token } = await link(env, "u1");
  await env.service.complete(submission(token));

  expect(await env.service.purge()).toBe(0);

  env.advance(366 * 86_400_000);
  expect(await env.service.purge()).toBe(1);
  expect(await env.store.recentRecords("g1", 10)).toHaveLength(0);
});
