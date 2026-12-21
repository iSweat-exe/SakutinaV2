import { logger } from "@/shared/logger.ts";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Turnstile tokens are about 1–2 KB; anything past this is not one. */
const MAX_BODY_BYTES = 4_096;
const VERIFY_TIMEOUT_MS = 5_000;

const json = (body: unknown, status = 200): Response => Response.json(body, { status });

type SiteverifyResponse = Readonly<{ success?: boolean; "error-codes"?: readonly string[] }>;

/** Checks a Turnstile token with Cloudflare; any failure to reach it counts as not verified. */
export async function verifyTurnstileToken(
  token: string,
  secret: string,
  remoteIp: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp) {
    body.set("remoteip", remoteIp);
  }

  try {
    const response = await fetchImpl(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!response.ok) {
      return false;
    }
    const verdict = (await response.json()) as SiteverifyResponse;
    if (verdict.success !== true) {
      // `invalid-input-secret` means the secret does not belong to the widget whose site key the panel uses.
      logger.warn("Turnstile token refused", { errorCodes: (verdict["error-codes"] ?? []).join(",") });
    }
    return verdict.success === true;
  } catch {
    return false;
  }
}

/**
 * `POST /api/v1/turnstile/verify` with `{ token, ip? }`. Called server-to-server by the panel (the secret lives only
 * here); answers `{ success }`, or 503 `unavailable` when no secret is configured so the caller can decide to fail open.
 */
export async function handleTurnstileVerify(request: Request, secret: string | null, fetchImpl: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }
  if (!secret) {
    return json({ error: "unavailable" }, 503);
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return json({ error: "bad_request" }, 400);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const { token, ip } = (parsed ?? {}) as Record<string, unknown>;
  if (typeof token !== "string" || token.length === 0 || token.length > 2_048) {
    return json({ error: "bad_request" }, 400);
  }

  const success = await verifyTurnstileToken(token, secret, typeof ip === "string" ? ip : null, fetchImpl);
  return json({ success });
}
