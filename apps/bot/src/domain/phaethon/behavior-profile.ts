import type { Counters } from "@/domain/activity/counters.ts";
import { inactivityReference, type MemberProfile } from "@/domain/members/member-profile.ts";
import { NIGHT_HOURS_UTC, TRUST_CHURN_HEAVY, TRUST_GRACE_DAYS } from "./phaethon-rules.ts";
import type { BehaviorTraits, TrustProfile } from "./phaethon-types.ts";

/**
 * Profil comportemental d'un membre. Pas une règle « la première qui s'applique » : on mesure huit traits normalisés
 * (0 à 1), chacun mêlant la position du membre parmi les autres membres actifs du serveur (rang centile) et une
 * référence absolue (indispensable quand le serveur est petit : le rang n'y veut rien dire). Chaque archétype est
 * ensuite un mélange pondéré de ces traits ; on garde le meilleur, le second s'il est proche, et un indice de confiance
 * qui tient à la fois à la quantité de données et à l'écart entre les deux premiers. Aucune lecture de contenu.
 */

const DAY_MS = 86_400_000;
const NIGHT = new Set(NIGHT_HOURS_UTC);

/** Valeurs de référence absolues (30 jours) : atteintes, le trait vaut 1. */
const REFERENCE = { messages: 400, voiceSeconds: 12 * 3_600, contacts: 15, averageLength: 120, reactions: 150 } as const;
/** Nombre de membres actifs à partir duquel le rang centile compte autant que la référence absolue. */
const FULL_RANK_AT = 60;
/** Un second profil n'est gardé que s'il atteint au moins ce score, et cette part du premier. */
const SECONDARY_MIN = 0.35;
const SECONDARY_RATIO = 0.65;
const MIN_NIGHT_MESSAGES = 20;

/** Ce que le serveur entier a fait : de quoi situer un membre parmi les autres. Calculé une fois par serveur. */
export type Community = Readonly<{
  messages: readonly number[];
  voiceSeconds: readonly number[];
  contacts: readonly number[];
  reactions: readonly number[];
}>;

export type MemberSignals = Readonly<{
  profile: MemberProfile;
  totals: Counters;
  identityChanges: number;
  /** Messages par heure UTC (24 valeurs). */
  hours: readonly number[];
  /** Jours distincts avec au moins un message, sur la fenêtre. */
  activeDays: number;
  /** Membres distincts à qui il a répondu, qu'il a mentionnés ou à qui il a réagi. */
  contacts: number;
  sent: number;
  received: number;
  windowDays: number;
  now: Date;
}>;

export type BehaviorResult = Readonly<{
  primary: TrustProfile;
  secondary: TrustProfile | null;
  /** 0 à 100 : fiabilité du profil, pas du membre. */
  confidence: number;
  traits: BehaviorTraits;
}>;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** Rang centile (0 à 1) d'une valeur parmi celles des membres actifs ; 0 pour une valeur nulle. */
export function percentile(values: readonly number[], value: number): number {
  if (value <= 0 || values.length === 0) {
    return 0;
  }

  const below = values.filter((other) => other < value).length;
  const equal = values.filter((other) => other === value).length;

  return clamp((below + equal / 2) / values.length);
}

/** Rang et référence absolue, mêlés selon la taille de la communauté active. */
function blend(values: readonly number[], value: number, reference: number): number {
  const weight = clamp(values.length / FULL_RANK_AT);

  return clamp(weight * percentile(values, value) + (1 - weight) * clamp(value / reference));
}

/** Concentration des messages sur quelques heures (0 = répartis, 1 = une seule heure) : 1 moins l'entropie normalisée. */
export function hourConcentration(hours: readonly number[]): number {
  const total = hours.reduce((sum, value) => sum + value, 0);

  if (total === 0) {
    return 0;
  }

  const entropy = hours.reduce((sum, value) => (value > 0 ? sum - (value / total) * Math.log2(value / total) : sum), 0);

  return clamp(1 - entropy / Math.log2(24));
}

/** Les huit traits d'un membre. */
export function traitsOf(signals: MemberSignals, community: Community): BehaviorTraits {
  const { totals, hours, activeDays, contacts, sent, received, identityChanges, windowDays } = signals;
  const nightMessages = hours.reduce((sum, value, hour) => (NIGHT.has(hour) ? sum + value : sum), 0);
  const hourTotal = hours.reduce((sum, value) => sum + value, 0);
  const nightShare = hourTotal > 0 ? nightMessages / hourTotal : 0;
  const reactions = totals.reactionsGiven;
  const reciprocity = sent > 0 && received > 0 ? Math.min(sent, received) / Math.max(sent, received) : 0;
  const volume = totals.messages + reactions;
  // Un trait fondé sur une proportion ne dit rien sans assez de matière.
  const gate = (amount: number, enough: number) => clamp(amount / enough);

  return {
    activity: blend(community.messages, totals.messages, REFERENCE.messages),
    voice: blend(community.voiceSeconds, totals.voiceSeconds, REFERENCE.voiceSeconds),
    social: clamp(0.7 * blend(community.contacts, contacts, REFERENCE.contacts) + 0.3 * reciprocity),
    regularity: clamp(0.75 * (activeDays / windowDays) + 0.25 * hourConcentration(hours) * gate(totals.messages, 30)),
    night: clamp(nightShare * gate(totals.messages, MIN_NIGHT_MESSAGES)),
    stability: clamp(1 - identityChanges / TRUST_CHURN_HEAVY),
    reaction: clamp(
      (reactions / (reactions + totals.messages + 1)) *
        gate(reactions, 15) *
        (0.6 + 0.4 * blend(community.reactions, reactions, REFERENCE.reactions)),
    ),
    media: clamp((totals.attachments / (totals.messages + 1)) * gate(totals.attachments, 8) * 1.6),
    verbosity: clamp(totals.characters / Math.max(1, totals.messages) / REFERENCE.averageLength) * gate(totals.messages, 20),
    burst: activeDays > 0 ? clamp(totals.messages / activeDays / 80) * (1 - activeDays / windowDays) * gate(volume, 60) : 0,
  };
}

type Archetype = Exclude<TrustProfile, "newcomer" | "ghost" | "chameleon">;

/** Poids de chaque archétype sur les traits (la somme des poids positifs vaut 1). */
const ARCHETYPES: Readonly<Record<Archetype, (t: BehaviorTraits) => number>> = {
  pillar: (t) => 0.4 * t.regularity + 0.25 * t.activity + 0.2 * t.social + 0.15 * t.stability,
  talker: (t) => 0.5 * t.activity + 0.25 * t.verbosity + 0.15 * t.regularity + 0.1 * t.social,
  social: (t) => 0.65 * t.social + 0.2 * t.activity + 0.15 * t.regularity,
  voice: (t) => 0.75 * t.voice + 0.15 * t.regularity + 0.1 * t.social,
  "night-owl": (t) => 0.6 * t.night + 0.2 * t.activity + 0.2 * t.regularity,
  reactor: (t) => 0.65 * t.reaction + 0.2 * t.regularity + 0.15 * (1 - t.activity),
  sharer: (t) => 0.7 * t.media + 0.3 * t.activity,
  sprinter: (t) => 0.7 * t.burst + 0.3 * (1 - t.regularity),
  regular: (t) => 0.5 * t.regularity + 0.3 * t.activity + 0.2 * t.stability,
  // Présent mais discret : peu de bruit, quelques passages.
  lurker: (t) => 0.4 * (1 - t.activity) + 0.2 * (1 - t.social) + 0.2 * (1 - t.voice) + 0.2 * t.regularity,
};

/** Quantité de données (0 à 1) : en dessous, tout profil est une supposition. */
export function sufficiencyOf(totals: Counters, activeDays: number): number {
  return clamp((totals.messages + (totals.voiceSeconds / 3_600) * 20 + totals.reactionsGiven * 0.5 + activeDays * 5) / 150);
}

export function behaviorOf(signals: MemberSignals, community: Community): BehaviorResult {
  const { profile, totals, identityChanges, activeDays, now } = signals;
  const traits = traitsOf(signals, community);
  const sufficiency = sufficiencyOf(totals, activeDays);
  const tenureDays = (now.getTime() - (profile.joinedAt ?? profile.firstSeenAt).getTime()) / DAY_MS;
  const idleDays = (now.getTime() - inactivityReference(profile).getTime()) / DAY_MS;

  const ranked = (Object.keys(ARCHETYPES) as Archetype[])
    .map((id) => ({ id, score: clamp(ARCHETYPES[id](traits)) }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const [best, next] = [ranked[0]!, ranked[1]];
  const margin = next ? clamp((best.score - next.score) / Math.max(best.score, 0.01)) : 1;
  const behavioral = Math.round(100 * (0.6 * sufficiency + 0.4 * margin));
  const secondary = (exclude: TrustProfile): TrustProfile | null => {
    const candidate = ranked.find((entry) => entry.id !== exclude);

    return candidate && candidate.score >= SECONDARY_MIN && candidate.score >= SECONDARY_RATIO * best.score ? candidate.id : null;
  };

  // Les trois états qui priment sur le comportement : on garde le meilleur archétype comme second profil.
  if (tenureDays < TRUST_GRACE_DAYS) {
    return {
      primary: "newcomer",
      secondary: sufficiency > 0.2 ? best.id : null,
      confidence: Math.round(60 + 30 * (1 - tenureDays / TRUST_GRACE_DAYS)),
      traits,
    };
  }

  if (identityChanges >= TRUST_CHURN_HEAVY) {
    return { primary: "chameleon", secondary: best.id, confidence: Math.min(95, 70 + (identityChanges - TRUST_CHURN_HEAVY) * 5), traits };
  }

  if (idleDays > 30) {
    return {
      primary: "ghost",
      secondary: sufficiency > 0.2 ? best.id : null,
      confidence: Math.min(95, 70 + Math.round(idleDays - 30)),
      traits,
    };
  }

  return { primary: best.id, secondary: secondary(best.id), confidence: behavioral, traits };
}

/** Ce que le serveur entier a fait : valeurs des membres actifs seulement (les zéros fausseraient les rangs). */
export function communityOf(
  rows: readonly Readonly<{ messages: number; voiceSeconds: number; contacts: number; reactions: number }>[],
): Community {
  const positive = (pick: (row: (typeof rows)[number]) => number) => rows.map(pick).filter((value) => value > 0);

  return {
    messages: positive((row) => row.messages),
    voiceSeconds: positive((row) => row.voiceSeconds),
    contacts: positive((row) => row.contacts),
    reactions: positive((row) => row.reactions),
  };
}
