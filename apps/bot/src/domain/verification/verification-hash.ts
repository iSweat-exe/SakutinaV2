import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { ClientInfo } from "./verification-types.ts";

/**
 * Remet une adresse IP sous une forme stable avant de la hacher : une IPv6 est ramenée à son préfixe /64 (un
 * abonné change d'adresse dans son préfixe), une IPv4 reste telle quelle, une IPv4 « mappée » est dépliée.
 */
export function normalizeIp(raw: string): string {
  const ip = raw.trim().toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip);

  if (mapped?.[1]) {
    return mapped[1];
  }

  if (!ip.includes(":")) {
    return ip;
  }

  const [head = "", tail = ""] = ip.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back] : front;

  return groups
    .slice(0, 4)
    .map((group) => group.padStart(4, "0"))
    .join(":");
}

/** HMAC-SHA256 : sans le sel secret du bot, le haché ne peut ni se lire ni se calculer. */
function hmac(salt: string, purpose: string, value: string): string {
  return createHmac("sha256", salt).update(`${purpose}\n${value}`).digest("hex");
}

export const hashIp = (salt: string, ip: string): string => hmac(salt, "ip", normalizeIp(ip));

/** Empreinte du navigateur : ce qu'il déclare, plus son user-agent, jamais gardé autrement qu'en haché. */
export function hashFingerprint(salt: string, userAgent: string, info: ClientInfo): string {
  return hmac(salt, "fp", JSON.stringify([userAgent, info.timezone, info.language, info.platform, info.screen, info.cores]));
}

/** Jeton du lien : 32 octets aléatoires, donnés une seule fois au membre ; la base ne garde que `hashToken`. */
export const newToken = (): string => randomBytes(32).toString("base64url");

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

/** Comparaison en temps constant du secret partagé avec le panneau. */
export function secretsMatch(expected: string, given: string | null): boolean {
  if (!given) {
    return false;
  }

  const a = createHash("sha256").update(expected).digest();
  const b = createHash("sha256").update(given).digest();

  return timingSafeEqual(a, b);
}
