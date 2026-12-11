import { createHmac, timingSafeEqual } from "node:crypto";

/** `avatar` is the Discord avatar hash (absent when the member has none). */
export type SessionClaims = Readonly<{
  userId: string;
  name: string;
  avatar?: string;
  guildId: string;
  channelId: string;
  expiresAt: number;
}>;

/** Long enough for an evening of play; the client asks for a new one when it reconnects. */
export const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

const sign = (payload: string, secret: string): string => createHmac("sha256", secret).update(payload).digest("base64url");

/** HMAC-signed token handed to the client after its Discord sign-in. It carries nothing secret. */
export function issueToken(claims: SessionClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");

  return `${payload}.${sign(payload, secret)}`;
}

export function verifyToken(token: string, secret: string, now: number): SessionClaims | null {
  const [payload, signature, extra] = token.split(".");

  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);

  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionClaims;

    return typeof claims.userId === "string" &&
      typeof claims.guildId === "string" &&
      typeof claims.channelId === "string" &&
      typeof claims.expiresAt === "number" &&
      claims.expiresAt > now
      ? claims
      : null;
  } catch {
    return null;
  }
}
