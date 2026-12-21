import { verifyTurnstileToken } from "@/http/turnstile.ts";
import { sanitizeClientInfo } from "@/domain/verification/risk-rules.ts";
import { secretsMatch } from "@/domain/verification/verification-hash.ts";
import type { VerificationApi } from "@/domain/verification/verification-api.ts";

const MAX_BODY_BYTES = 8_192;
const SECRET_HEADER = "x-sakutina-secret";

const json = (body: unknown, status = 200): Response => Response.json(body, { status });

type Dependencies = Readonly<{
  api: VerificationApi | null;
  /** Secret partagé avec le panneau : sans lui, personne ne peut fournir une IP de confiance. */
  apiSecret: string | null;
  turnstileSecret: string | null;
  fetchImpl?: typeof fetch;
}>;

const text = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= max ? value : null;

/**
 * Routes appelées par le panneau (jamais par un navigateur) : `/api/v1/verification/inspect` et `/complete`. Chacune exige
 * le secret partagé, parce que l'adresse IP et le user-agent qu'elles reçoivent doivent venir du serveur du panneau, pas du
 * membre. Sans secret, sans sel ou sans clé Turnstile : 503, et la page affiche « indisponible » (jamais d'échec ouvert).
 */
export async function handleVerification(request: Request, route: "inspect" | "complete", deps: Dependencies): Promise<Response> {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (!deps.api || !deps.apiSecret || !deps.turnstileSecret || !deps.api.available()) {
    return json({ error: "unavailable" }, 503);
  }

  if (!secretsMatch(deps.apiSecret, request.headers.get(SECRET_HEADER))) {
    return json({ error: "forbidden" }, 403);
  }

  const raw = await request.text();

  if (raw.length > MAX_BODY_BYTES) {
    return json({ error: "bad_request" }, 400);
  }

  let parsed: Record<string, unknown>;

  try {
    parsed = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const token = text(parsed.token, 128);

  if (!token) {
    return json({ error: "bad_request" }, 400);
  }

  if (route === "inspect") {
    const info = await deps.api.inspect(token);

    return json(info ? { valid: true, ...info } : { valid: false });
  }

  const captcha = text(parsed.captcha, 2_048);
  const ip = text(parsed.ip, 64);
  const userAgent = text(parsed.userAgent, 512) ?? "";

  if (!captcha || !ip) {
    return json({ error: "bad_request" }, 400);
  }

  if (deps.api.tooManyAttempts(ip)) {
    return json({ ok: false, reason: "limited" });
  }

  // Le CAPTCHA d'abord, sans toucher au lien : un test raté ne brûle pas le lien du membre.
  if (!(await verifyTurnstileToken(captcha, deps.turnstileSecret, ip, deps.fetchImpl))) {
    return json({ ok: false, reason: "captcha" });
  }

  const country = text(parsed.country, 2);
  const result = await deps.api.complete({
    token,
    ip,
    userAgent,
    country: country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : null,
    client: sanitizeClientInfo(parsed.client),
  });

  return json(result);
}
