import {
  ALERT_THRESHOLD,
  assessRisk,
  LINK_TTL_MS,
  LINK_WINDOW_MS,
  LINKS_PER_WINDOW,
  SHARED_WINDOW_DAYS,
  VERIFICATION_RETENTION_DAYS,
} from "./risk-rules.ts";
import { hashFingerprint, hashIp, hashToken, newToken } from "./verification-hash.ts";
import type { VerificationStore } from "./verification-store.ts";
import type { ClientInfo, Gate, NewGate, RiskAssessment, RiskKind } from "./verification-types.ts";

const DAY_MS = 86_400_000;
const MAX_SIGNALS = 200;
/** Tentatives de vérification par IP et par fenêtre, avant de dire d'attendre. */
const ATTEMPTS_PER_WINDOW = 10;
const ATTEMPT_WINDOW_MS = 10 * 60_000;
const MAX_TRACKED_ADDRESSES = 5_000;

export type IssueResult = Readonly<{ ok: true; url: string; expiresAt: Date }> | Readonly<{ ok: false; reason: "limited" }>;

/** Un lien que la page peut afficher : jamais de donnée du membre, seulement le nom du portail. */
export type LinkInfo = Readonly<{ gate: Gate; userId: string; expiresAt: Date }>;

export type Submission = Readonly<{
  token: string;
  ip: string;
  userAgent: string;
  country: string | null;
  client: ClientInfo;
}>;

export type Verified = Readonly<{
  recordId: string;
  gate: Gate;
  userId: string;
  assessment: RiskAssessment;
  /** Doit-on prévenir le personnel ? */
  alert: boolean;
}>;

/**
 * La vérification anti-bot côté règles : portails, liens à usage unique, preuves et score de risque. N'agit jamais sur
 * Discord : `discord/verification/` donne le rôle et alerte le personnel. Sans sel secret, rien n'est émis : on ne
 * garde jamais d'IP ou d'empreinte qu'on ne saurait pas hacher.
 */
export class VerificationService {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly store: VerificationStore,
    private readonly salt: string | null,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Faux tant que le sel secret manque : le bot refuse alors de créer des portails. */
  get available(): boolean {
    return this.salt !== null;
  }

  createGate(gate: NewGate): Promise<Gate> {
    return this.store.createGate(gate);
  }

  gate(id: string): Promise<Gate | null> {
    return this.store.gate(id);
  }

  gates(guildId: string): Promise<readonly Gate[]> {
    return this.store.gates(guildId);
  }

  setGateMessage(id: string, messageId: string): Promise<void> {
    return this.store.setGateMessage(id, messageId);
  }

  /** Donne un lien neuf (10 minutes, un seul usage) à ce membre, dans la limite de 5 liens par 10 minutes. */
  async issueLink(gate: Gate, userId: string, panelUrl: string): Promise<IssueResult> {
    const now = this.clock();
    const token = newToken();
    const expiresAt = new Date(now.getTime() + LINK_TTL_MS);
    const issued = await this.store.issueLink(
      { tokenHash: hashToken(token), gateId: gate.id, guildId: gate.guildId, userId, expiresAt, createdAt: now },
      new Date(now.getTime() - LINK_WINDOW_MS),
      LINKS_PER_WINDOW,
    );

    return issued ? { ok: true, url: `${panelUrl}/verify/${token}`, expiresAt } : { ok: false, reason: "limited" };
  }

  /** Le lien est-il encore bon, et pour quel portail ? `null` : inconnu, utilisé, expiré ou portail coupé. */
  async inspect(token: string): Promise<LinkInfo | null> {
    const link = await this.store.link(hashToken(token));

    if (!link || link.usedAt || link.expiresAt <= this.clock()) {
      return null;
    }

    const gate = await this.store.gate(link.gateId);

    return gate?.enabled ? { gate, userId: link.userId, expiresAt: link.expiresAt } : null;
  }

  /** Trop de tentatives depuis cette IP ? Compte la tentative. Borné en mémoire : les plus anciennes adresses sont oubliées. */
  tooManyAttempts(ip: string): boolean {
    if (!this.salt) {
      return true;
    }

    const key = hashIp(this.salt, ip);
    const now = this.clock().getTime();
    const recent = (this.attempts.get(key) ?? []).filter((at) => now - at < ATTEMPT_WINDOW_MS);

    recent.push(now);
    this.attempts.delete(key);
    this.attempts.set(key, recent);

    if (this.attempts.size > MAX_TRACKED_ADDRESSES) {
      const oldest = this.attempts.keys().next().value;

      if (oldest !== undefined) {
        this.attempts.delete(oldest);
      }
    }

    return recent.length > ATTEMPTS_PER_WINDOW;
  }

  /**
   * Le CAPTCHA est réussi : consomme le lien (un seul passage, même si deux onglets valident ensemble), note la
   * vérification et calcule le risque. `null` si le lien n'est plus bon.
   */
  async complete(submission: Submission, proxy: boolean | null = null): Promise<Verified | null> {
    if (!this.salt) {
      return null;
    }

    const now = this.clock();
    const link = await this.store.consumeLink(hashToken(submission.token), now);

    if (!link) {
      return null;
    }

    const gate = await this.store.gate(link.gateId);

    if (!gate?.enabled) {
      return null;
    }

    const ipHash = hashIp(this.salt, submission.ip);
    const fingerprintHash = hashFingerprint(this.salt, submission.userAgent, submission.client);
    const since = new Date(now.getTime() - SHARED_WINDOW_DAYS * DAY_MS);
    const [signals, sharedIp, sharedFingerprint] = await Promise.all([
      this.store.signalsFor(link.userId, ipHash, MAX_SIGNALS),
      this.store.sharedIpAccounts(ipHash, link.userId, since),
      this.store.sharedFingerprintAccounts(fingerprintHash, link.userId, since),
    ]);

    const assessment = assessRisk({
      signals,
      sharedIpAccounts: sharedIp,
      sharedFingerprintAccounts: sharedFingerprint,
      proxy,
      userAgent: submission.userAgent,
      at: now,
    });

    const recordId = await this.store.addRecord(
      {
        guildId: link.guildId,
        gateId: gate.id,
        userId: link.userId,
        ipHash,
        fingerprintHash,
        userAgent: submission.userAgent.slice(0, 512),
        country: submission.country,
        clientInfo: submission.client,
        proxy,
        riskScore: assessment.score,
        riskReasons: assessment.reasons,
      },
      now,
    );

    return { recordId, gate, userId: link.userId, assessment, alert: assessment.score >= ALERT_THRESHOLD };
  }

  gatesToPost(limit: number): Promise<readonly Gate[]> {
    return this.store.gatesToPost(limit);
  }

  markGate(id: string, status: "posted" | "failed", messageId: string | null): Promise<void> {
    return this.store.markGate(id, status, messageId);
  }

  setGateEnabled(id: string, enabled: boolean): Promise<void> {
    return this.store.setGateEnabled(id, enabled);
  }

  markRoleGiven(recordId: string): Promise<void> {
    return this.store.markRoleGiven(recordId);
  }

  recentRecords(guildId: string, limit: number) {
    return this.store.recentRecords(guildId, limit);
  }

  /** Un comportement prouvé, vu par le bot : alimente le score de toutes les IP que ce compte a utilisées. */
  report(guildId: string, userId: string, kind: RiskKind): Promise<boolean> {
    return this.store.addSignal(guildId, userId, kind, this.clock());
  }

  /** Retire un fait noté depuis `since` sur ce serveur (bannissement fait par une attaque, annulé ensuite). */
  retract(guildId: string, userId: string, kind: RiskKind, since: Date): Promise<void> {
    return this.store.removeSignal(guildId, userId, kind, since);
  }

  /** Révision par un propriétaire du bot : annule les faits d'un compte. */
  revoke(userId: string, by: string): Promise<number> {
    return this.store.revokeSignals(userId, by, this.clock());
  }

  purge(): Promise<number> {
    return this.store.purge(new Date(this.clock().getTime() - VERIFICATION_RETENTION_DAYS * DAY_MS));
  }
}
