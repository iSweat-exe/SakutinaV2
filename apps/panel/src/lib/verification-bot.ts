import "server-only";
import { botBaseUrl } from "@/lib/bot-health";

/** What the bot says about a verification link. `null` fields never reach a browser: this is the whole answer. */
export type LinkInfo =
  | Readonly<{ state: "valid"; guildName: string; guildIcon: string | null; title: string; expiresAt: string }>
  | Readonly<{ state: "invalid" }>
  | Readonly<{ state: "unavailable" }>;

export type CompleteReason = "invalid" | "captcha" | "limited" | "unavailable";
export type CompleteAnswer =
  Readonly<{ ok: true; guildName: string; roleGiven: boolean }> | Readonly<{ ok: false; reason: CompleteReason }>;

/**
 * Calls the bot's verification endpoints with the shared secret. The bot refuses any request without it, because the IP
 * address and browser it records must come from this server, never from the visitor.
 * Verification fails closed: no secret or an unreachable bot means "unavailable", never a pass.
 */
async function callBot(route: "inspect" | "complete", body: Record<string, unknown>): Promise<unknown | null> {
  const secret = process.env.VERIFICATION_API_SECRET?.trim();

  if (!secret) {
    return null;
  }

  try {
    const response = await fetch(`${botBaseUrl()}/api/v1/verification/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sakutina-secret": secret },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export async function inspectLink(token: string): Promise<LinkInfo> {
  const answer = await callBot("inspect", { token });

  if (!isRecord(answer)) {
    return { state: "unavailable" };
  }

  if (
    answer.valid === true &&
    typeof answer.guildName === "string" &&
    typeof answer.title === "string" &&
    typeof answer.expiresAt === "string"
  ) {
    return {
      state: "valid",
      guildName: answer.guildName,
      guildIcon: typeof answer.guildIcon === "string" ? answer.guildIcon : null,
      title: answer.title,
      expiresAt: answer.expiresAt,
    };
  }

  return { state: "invalid" };
}

export type Submission = Readonly<{
  token: string;
  captcha: string;
  ip: string;
  userAgent: string;
  country: string | null;
  client: unknown;
}>;

export async function completeVerification(submission: Submission): Promise<CompleteAnswer> {
  const answer = await callBot("complete", submission);

  if (!isRecord(answer)) {
    return { ok: false, reason: "unavailable" };
  }

  if (answer.ok === true && typeof answer.guildName === "string" && typeof answer.roleGiven === "boolean") {
    return { ok: true, guildName: answer.guildName, roleGiven: answer.roleGiven };
  }

  const reason = answer.reason;

  return { ok: false, reason: reason === "captcha" || reason === "limited" || reason === "invalid" ? reason : "unavailable" };
}
