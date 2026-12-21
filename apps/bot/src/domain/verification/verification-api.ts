import type { Submission } from "./verification-service.ts";

export type LinkSummary = Readonly<{ guildName: string; guildIcon: string | null; title: string; expiresAt: Date }>;

export type CompleteResult =
  | Readonly<{ ok: true; guildName: string; roleGiven: boolean }>
  | Readonly<{ ok: false; reason: "invalid" | "captcha" | "limited" | "unavailable" }>;

/** Ce que la page web demande au bot : décrire un lien, puis conclure la vérification une fois le CAPTCHA réussi. */
export type VerificationApi = Readonly<{
  available: () => boolean;
  tooManyAttempts: (ip: string) => boolean;
  inspect: (token: string) => Promise<LinkSummary | null>;
  complete: (submission: Submission) => Promise<CompleteResult>;
}>;
