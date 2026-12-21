export type GateStatus = "pending" | "posted" | "failed";

/** Un portail : un bouton dans un salon qui mène à la page de vérification et donne `roleId` en cas de réussite. */
export type Gate = Readonly<{
  id: string;
  guildId: string;
  channelId: string;
  messageId: string | null;
  roleId: string;
  title: string;
  buttonLabel: string;
  enabled: boolean;
  /** `pending` : demandé par le panneau, que le bot doit encore publier ; `failed` : le salon n'a pas pu recevoir le message. */
  status: GateStatus;
  createdBy: string;
  createdAt: Date;
}>;

export type NewGate = Pick<Gate, "guildId" | "channelId" | "roleId" | "title" | "buttonLabel" | "createdBy">;

/** Lien à usage unique. Seule l'empreinte du jeton est connue de la base. */
export type VerificationLink = Readonly<{
  tokenHash: string;
  gateId: string;
  guildId: string;
  userId: string;
  expiresAt: Date;
  usedAt: Date | null;
}>;

/** Ce que le navigateur du membre a déclaré, tel que la page le décrit à l'avance. Rien d'autre n'est lu. */
export type ClientInfo = Readonly<{
  timezone: string;
  language: string;
  platform: string;
  screen: string;
  cores: number;
}>;

export type VerificationRecord = Readonly<{
  id: string;
  guildId: string;
  gateId: string;
  userId: string;
  /** HMAC de l'adresse IP : permet de recouper des comptes, jamais de la lire. */
  ipHash: string;
  fingerprintHash: string;
  userAgent: string;
  country: string | null;
  clientInfo: ClientInfo;
  proxy: boolean | null;
  riskScore: number;
  riskReasons: readonly RiskReason[];
  roleGiven: boolean;
  verifiedAt: Date;
}>;

/** Nature d'un comportement prouvé. « nuke » : suppression en masse de salons ou de rôles. */
export const RISK_KINDS = ["raid", "nuke", "ban"] as const;
export type RiskKind = (typeof RISK_KINDS)[number];

/** Un fait prouvé, sans serveur d'origine ni identité visible côté personnel (le serveur ne sert qu'au plafond par serveur). */
export type RiskSignal = Readonly<{
  guildId: string;
  userId: string;
  kind: RiskKind;
  occurredAt: Date;
}>;

export type RiskReason =
  | Readonly<{ code: "raid" | "nuke" | "ban"; count: number }>
  | Readonly<{ code: "shared_ip"; count: number }>
  | Readonly<{ code: "shared_fingerprint"; count: number }>
  | Readonly<{ code: "proxy" }>
  | Readonly<{ code: "automation" }>;

export type RiskLevel = "none" | "moderate" | "high";

export type RiskAssessment = Readonly<{ score: number; level: RiskLevel; reasons: readonly RiskReason[] }>;
