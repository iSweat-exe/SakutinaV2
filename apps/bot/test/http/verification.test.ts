import { expect, test } from "bun:test";

import type { VerificationApi } from "@/domain/verification/verification-api.ts";
import { handleVerification } from "@/http/verification.ts";

const SECRET = "partagé";
const calls: string[] = [];

function api(over: Partial<VerificationApi> = {}): VerificationApi {
  return {
    available: () => true,
    tooManyAttempts: () => false,
    inspect: async () => ({ guildName: "Serveur", guildIcon: null, title: "Vérification", expiresAt: new Date("2026-12-21T12:10:00Z") }),
    complete: async (submission) => {
      calls.push(`complete:${submission.ip}:${submission.country}`);
      return { ok: true, guildName: "Serveur", roleGiven: true };
    },
    ...over,
  };
}

const turnstile = (success: boolean): typeof fetch => (async () => Response.json({ success })) as unknown as typeof fetch;

const post = (body: unknown, secret: string | null = SECRET) =>
  new Request("http://bot/api/v1/verification/complete", {
    method: "POST",
    headers: secret ? { "x-sakutina-secret": secret } : {},
    body: JSON.stringify(body),
  });

const valid = { token: "jeton", captcha: "ok", ip: "203.0.113.7", userAgent: "Mozilla/5.0 test", country: "fr", client: {} };

const call = (request: Request, route: "inspect" | "complete", over: Partial<Parameters<typeof handleVerification>[2]> = {}) =>
  handleVerification(request, route, { api: api(), apiSecret: SECRET, turnstileSecret: "ts", fetchImpl: turnstile(true), ...over });

test("sans le secret partagé, personne ne peut fournir une IP : 403", async () => {
  expect((await call(post(valid, null), "complete")).status).toBe(403);
  expect((await call(post(valid, "autre"), "complete")).status).toBe(403);
  expect(calls).toHaveLength(0);
});

test("sans secret, sans clé Turnstile ou sans sel : 503, jamais d'échec ouvert", async () => {
  expect((await call(post(valid), "complete", { apiSecret: null })).status).toBe(503);
  expect((await call(post(valid), "complete", { turnstileSecret: null })).status).toBe(503);
  expect((await call(post(valid), "complete", { api: api({ available: () => false }) })).status).toBe(503);
  expect((await call(post(valid), "complete", { api: null })).status).toBe(503);
});

test("seule la méthode POST est acceptée", async () => {
  expect((await call(new Request("http://bot/x"), "inspect")).status).toBe(405);
});

test("inspect décrit un lien valide, et dit « invalide » sans rien révéler sinon", async () => {
  const ok = await (await call(post({ token: "jeton" }), "inspect")).json();
  expect(ok).toMatchObject({ valid: true, guildName: "Serveur", title: "Vérification" });

  const none = await (await call(post({ token: "jeton" }), "inspect", { api: api({ inspect: async () => null }) })).json();
  expect(none).toEqual({ valid: false });
});

test("un CAPTCHA raté ne consomme pas le lien", async () => {
  calls.length = 0;
  const body = await (await call(post(valid), "complete", { fetchImpl: turnstile(false) })).json();

  expect(body).toEqual({ ok: false, reason: "captcha" });
  expect(calls).toHaveLength(0);
});

test("un CAPTCHA réussi conclut la vérification avec l'IP et le pays donnés par le panneau", async () => {
  calls.length = 0;
  const body = await (await call(post(valid), "complete")).json();

  expect(body).toEqual({ ok: true, guildName: "Serveur", roleGiven: true });
  expect(calls).toEqual(["complete:203.0.113.7:FR"]);
});

test("trop de tentatives depuis une IP : « limited », sans appeler Cloudflare", async () => {
  let asked = false;
  const spy = (async () => ((asked = true), Response.json({ success: true }))) as unknown as typeof fetch;
  const body = await (await call(post(valid), "complete", { api: api({ tooManyAttempts: () => true }), fetchImpl: spy })).json();

  expect(body).toEqual({ ok: false, reason: "limited" });
  expect(asked).toBe(false);
});

test("une requête incomplète ou trop grosse est refusée", async () => {
  expect((await call(post({ token: "jeton" }), "complete")).status).toBe(400);
  expect((await call(post({ ...valid, ip: undefined }), "complete")).status).toBe(400);
  expect((await call(post({ ...valid, captcha: "x".repeat(9_000) }), "complete")).status).toBe(400);
  expect(
    (await call(new Request("http://bot/x", { method: "POST", headers: { "x-sakutina-secret": SECRET }, body: "pas du json" }), "inspect"))
      .status,
  ).toBe(400);
});
