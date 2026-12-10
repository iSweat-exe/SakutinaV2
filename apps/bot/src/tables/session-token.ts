import { createHmac, timingSafeEqual } from "node:crypto";

export type SessionClaims = Readonly<{ userId: string; name: string; guildId: string; channelId: string; expiresAt: number }>;

/** Durée d'un jeton de session : assez pour une soirée de jeu, le client en redemande un à la reconnexion. */
export const SESSION_TTL_MS = 6 * 60 * 60 * 1000;

const sign = (payload: string, secret: string): string => createHmac("sha256", secret).update(payload).digest("base64url");

/** Jeton signé (HMAC) remis au client après son identification Discord ; il ne contient rien de secret. */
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

    return typeof claims.userId === "string" && typeof claims.guildId === "string" && typeof claims.channelId === "string" && typeof claims.expiresAt === "number" && claims.expiresAt > now ? claims : null;
  } catch {
    return null;
  }
}
