import type { Gate, NewGate, RiskKind, RiskSignal, VerificationLink, VerificationRecord } from "./verification-types.ts";

export type NewRecord = Omit<VerificationRecord, "id" | "verifiedAt" | "roleGiven">;

/** Persistance des portails, des liens à usage unique, des preuves de vérification et des faits de risque. */
export interface VerificationStore {
  createGate(gate: NewGate): Promise<Gate>;
  gate(id: string): Promise<Gate | null>;
  gates(guildId: string): Promise<readonly Gate[]>;
  setGateMessage(id: string, messageId: string): Promise<void>;
  setGateEnabled(id: string, enabled: boolean): Promise<void>;
  /** Portails créés depuis le panneau, que le bot n'a pas encore publiés. */
  gatesToPost(limit: number): Promise<readonly Gate[]>;
  markGate(id: string, status: "posted" | "failed", messageId: string | null): Promise<void>;

  /** Enregistre un lien ; `false` si le membre en a déjà demandé `limit` depuis `since` (limite de débit). */
  issueLink(
    link: Pick<VerificationLink, "tokenHash" | "gateId" | "guildId" | "userId" | "expiresAt"> & Readonly<{ createdAt: Date }>,
    since: Date,
    limit: number,
  ): Promise<boolean>;
  link(tokenHash: string): Promise<VerificationLink | null>;
  /** Marque le lien utilisé, d'un seul tenant ; `null` s'il l'est déjà ou s'il a expiré. */
  consumeLink(tokenHash: string, at: Date): Promise<VerificationLink | null>;

  addRecord(record: NewRecord, at: Date): Promise<string>;
  markRoleGiven(recordId: string): Promise<void>;
  /** Autres comptes (que `userId`) vus avec cette IP ou cette empreinte depuis `since`. */
  sharedIpAccounts(ipHash: string, userId: string, since: Date): Promise<number>;
  sharedFingerprintAccounts(fingerprintHash: string, userId: string, since: Date): Promise<number>;
  /** Vérifications récentes d'un serveur, plus récentes d'abord. */
  recentRecords(guildId: string, limit: number): Promise<readonly VerificationRecord[]>;

  /** Faits du compte et de ceux qui ont utilisé cette IP (non révoqués), du plus récent au plus ancien, bornés. */
  signalsFor(userId: string, ipHash: string, limit: number): Promise<readonly Readonly<{ signal: RiskSignal; viaIp: boolean }>[]>;
  /** Un fait par (serveur, compte, nature) ; `false` s'il existait déjà. */
  addSignal(guildId: string, userId: string, kind: RiskKind, at: Date): Promise<boolean>;
  /** Efface un fait noté depuis `since` : la victime d'une attaque annulée n'a rien fait. */
  removeSignal(guildId: string, userId: string, kind: RiskKind, since: Date): Promise<void>;
  /** Annule les faits d'un compte (révision par un propriétaire du bot) ; renvoie leur nombre. */
  revokeSignals(userId: string, by: string, at: Date): Promise<number>;

  /** Supprime preuves, faits et liens plus vieux que `before` (conservation d'un an). */
  purge(before: Date): Promise<number>;
}
