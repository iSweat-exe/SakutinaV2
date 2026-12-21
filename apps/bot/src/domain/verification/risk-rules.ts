import type { ClientInfo, RiskAssessment, RiskKind, RiskLevel, RiskReason, RiskSignal } from "./verification-types.ts";

const DAY_MS = 86_400_000;

/** Un lien ou une preuve plus vieux que cela n'existe plus : purge dans `app/background-jobs.ts`. */
export const VERIFICATION_RETENTION_DAYS = 365;
export const LINK_TTL_MS = 10 * 60_000;
/** Liens qu'un membre peut demander dans la fenêtre ci-dessous, avant d'attendre. */
export const LINKS_PER_WINDOW = 5;
export const LINK_WINDOW_MS = 10 * 60_000;
/** Fenêtre où des comptes sur la même IP ou la même empreinte comptent comme « liés ». */
export const SHARED_WINDOW_DAYS = 30;

const KIND_WEIGHT: Readonly<Record<RiskKind, number>> = { raid: 30, nuke: 45, ban: 20 };
/** Un fait pèse moitié moins tous les 120 jours. */
const HALF_LIFE_DAYS = 120;
/** Un fait porté par un autre compte de la même IP compte moins que celui du compte lui-même. */
const VIA_IP_FACTOR = 0.6;
/** Un seul serveur ne peut pas, seul, faire monter un compte jusqu'à l'alerte : son apport est plafonné. */
export const GUILD_CAP = 35;
export const ALERT_THRESHOLD = 40;
export const HIGH_THRESHOLD = 70;

const AUTOMATION_AGENT =
  /headless|phantomjs|puppeteer|playwright|selenium|curl\/|wget\/|python-requests|python-urllib|aiohttp|httpclient|okhttp|go-http|scrapy|node-fetch|axios|libwww|bot\b|spider|crawl/i;

/** Un client qui ne se présente pas, ou qui se présente comme un outil, n'est pas un navigateur. */
export function looksAutomated(userAgent: string): boolean {
  return userAgent.trim().length < 12 || AUTOMATION_AGENT.test(userAgent);
}

/** Les champs que la page est autorisée à envoyer, bornés : tout le reste est ignoré. */
export function sanitizeClientInfo(raw: unknown): ClientInfo {
  const source = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
  const cores =
    typeof source.cores === "number" && Number.isFinite(source.cores) ? Math.min(Math.max(Math.trunc(source.cores), 0), 256) : 0;

  return {
    timezone: text(source.timezone, 64),
    language: text(source.language, 35),
    platform: text(source.platform, 64),
    screen: /^\d{2,5}x\d{2,5}x\d{1,3}$/.test(text(source.screen, 16)) ? text(source.screen, 16) : "",
    cores,
  };
}

export type RiskInput = Readonly<{
  /** Faits du compte (`own`) et des autres comptes qui ont utilisé la même IP (`viaIp`). */
  signals: readonly Readonly<{ signal: RiskSignal; viaIp: boolean }>[];
  /** Autres comptes vus avec la même IP / la même empreinte dans la fenêtre. */
  sharedIpAccounts: number;
  sharedFingerprintAccounts: number;
  proxy: boolean | null;
  userAgent: string;
  at: Date;
}>;

const levelOf = (score: number): RiskLevel => (score >= HIGH_THRESHOLD ? "high" : score >= ALERT_THRESHOLD ? "moderate" : "none");

/**
 * Score de risque de 0 à 100 d'un membre qui se vérifie. Pur : aucune base, aucune horloge. Les faits viennent
 * des comportements que le bot a détectés lui-même (jamais d'une déclaration manuelle), décroissent avec le temps
 * et sont plafonnés par serveur ; les autres signaux (IP ou empreinte partagées, proxy, client automatisé) sont plus
 * faibles et ne déclenchent pas l'alerte seuls, sauf cumulés.
 */
export function assessRisk(input: RiskInput): RiskAssessment {
  const reasons: RiskReason[] = [];
  const perGuild = new Map<string, number>();
  const counts: Record<RiskKind, number> = { raid: 0, nuke: 0, ban: 0 };

  for (const { signal, viaIp } of input.signals) {
    const ageDays = Math.max(0, (input.at.getTime() - signal.occurredAt.getTime()) / DAY_MS);
    const weight = KIND_WEIGHT[signal.kind] * 0.5 ** (ageDays / HALF_LIFE_DAYS) * (viaIp ? VIA_IP_FACTOR : 1);

    perGuild.set(signal.guildId, (perGuild.get(signal.guildId) ?? 0) + weight);
    counts[signal.kind] += 1;
  }

  let score = 0;

  for (const total of perGuild.values()) {
    score += Math.min(total, GUILD_CAP);
  }

  for (const kind of ["nuke", "raid", "ban"] as const) {
    if (counts[kind] > 0) {
      reasons.push({ code: kind, count: counts[kind] });
    }
  }

  if (input.sharedIpAccounts >= 6) {
    score += 30;
    reasons.push({ code: "shared_ip", count: input.sharedIpAccounts });
  } else if (input.sharedIpAccounts >= 3) {
    score += 15;
    reasons.push({ code: "shared_ip", count: input.sharedIpAccounts });
  }

  if (input.sharedFingerprintAccounts >= 3) {
    score += 10;
    reasons.push({ code: "shared_fingerprint", count: input.sharedFingerprintAccounts });
  }

  if (input.proxy === true) {
    score += 15;
    reasons.push({ code: "proxy" });
  }

  if (looksAutomated(input.userAgent)) {
    score += 25;
    reasons.push({ code: "automation" });
  }

  const rounded = Math.min(100, Math.round(score));

  return { score: rounded, level: levelOf(rounded), reasons };
}
