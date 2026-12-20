import type { Counters } from "@/domain/activity/counters.ts";
import { inactivityReference, type MemberProfile } from "@/domain/members/member-profile.ts";
import {
  TRUST_ACTIVE_MESSAGES,
  TRUST_ACTIVE_VOICE_SECONDS,
  TRUST_BASE_SCORE,
  TRUST_CHURN_HEAVY,
  TRUST_CHURN_MILD,
  TRUST_GRACE_DAYS,
  TRUST_REJOINS,
} from "./phaethon-rules.ts";
import type { TrustFactor, TrustProfile } from "./phaethon-types.ts";

const DAY_MS = 86_400_000;
const DISCORD_EPOCH = 1_420_070_400_000n;

/** Date de création d'un compte Discord, lue dans son identifiant (flocon) ; `null` si l'identifiant n'en est pas un. */
export function accountCreatedAt(memberId: string): Date | null {
  if (!/^\d{15,20}$/.test(memberId)) {
    return null;
  }

  return new Date(Number((BigInt(memberId) >> 22n) + DISCORD_EPOCH));
}

export type TrustInput = Readonly<{
  profile: MemberProfile;
  /** Compteurs de la fenêtre d'observation (30 jours). */
  totals: Counters;
  /** Changements de nom, de pseudo ou d'avatar sur la fenêtre. */
  identityChanges: number;
  now: Date;
}>;

export type TrustResult = Readonly<{ score: number; profile: TrustProfile; factors: readonly TrustFactor[] }>;

const daysBetween = (from: Date, to: Date) => (to.getTime() - from.getTime()) / DAY_MS;

/**
 * Note de fiabilité d'un membre : on part d'une base neutre, chaque facteur ajoute ou retire des points, et chaque
 * facteur est renvoyé avec ses points pour que le score reste explicable. Ce n'est jamais un jugement : seulement
 * un tri qui met en avant les comptes à regarder.
 */
export function computeTrust({ profile, totals, identityChanges, now }: TrustInput): TrustResult {
  const factors: TrustFactor[] = [];
  const add = (id: TrustFactor["id"], points: number) => factors.push({ id, points });

  const created = accountCreatedAt(profile.memberId);
  const accountDays = created ? daysBetween(created, now) : Number.POSITIVE_INFINITY;
  const tenureDays = daysBetween(profile.joinedAt ?? profile.firstSeenAt, now);
  const idleDays = daysBetween(inactivityReference(profile), now);
  const graced = tenureDays < TRUST_GRACE_DAYS;
  const active = totals.messages >= TRUST_ACTIVE_MESSAGES || totals.voiceSeconds >= TRUST_ACTIVE_VOICE_SECONDS;

  if (accountDays < 7) add("account-new", -25);
  else if (accountDays < 30) add("account-young", -12);
  else if (accountDays >= 365) add("account-old", 10);

  if (tenureDays < 3) add("member-new", -8);
  else if (tenureDays >= 90) add("member-veteran", 10);

  if (active) add("active", 15);
  else if (totals.messages > 0 || totals.voiceSeconds > 0) add("some-activity", 5);
  else if (!graced) add("silent", -10);

  if (profile.lastActiveAt && idleDays <= 7) add("recent", 10);
  else if (!graced && idleDays > 30) add("dormant", -10);

  if (identityChanges >= TRUST_CHURN_HEAVY) add("identity-unstable", -20);
  else if (identityChanges >= TRUST_CHURN_MILD) add("identity-churn", -8);

  if (totals.joins >= TRUST_REJOINS) add("rejoins", -10);

  // Seulement quand l'avatar est connu et vide : un membre jamais synchronisé n'est pas pénalisé.
  if (profile.avatar === null) add("no-avatar", -5);

  const raw = TRUST_BASE_SCORE + factors.reduce((sum, factor) => sum + factor.points, 0);
  const score = Math.min(100, Math.max(0, raw));

  return { score, profile: profileTypeOf({ totals, identityChanges, tenureDays, idleDays, active }), factors };
}

/** Le profil type : la première règle qui s'applique, de la plus parlante à la plus générale. */
function profileTypeOf(facts: {
  totals: Counters;
  identityChanges: number;
  tenureDays: number;
  idleDays: number;
  active: boolean;
}): TrustProfile {
  const { totals, identityChanges, tenureDays, idleDays, active } = facts;
  const interactions = totals.replies + totals.reactionsGiven;

  if (tenureDays < TRUST_GRACE_DAYS) return "newcomer";
  if (identityChanges >= TRUST_CHURN_HEAVY) return "chameleon";
  if (idleDays > 30) return "ghost";
  if (totals.voiceSeconds >= 5 * 3_600 && totals.voiceSeconds / 60 > totals.messages) return "voice";
  if (totals.messages >= 300) return "talker";
  if (interactions >= 30 && interactions >= totals.messages * 0.5) return "social";
  if (active) return "regular";

  return "lurker";
}
