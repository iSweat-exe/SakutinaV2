/** Shape of the JSON returned by `panel_verification`, and its validation (no I/O). */
export type RiskReason = Readonly<{ code: string; count: number | null }>;

export type Gate = Readonly<{
  id: string;
  channelId: string;
  roleId: string;
  title: string;
  buttonLabel: string;
  enabled: boolean;
  createdAt: string;
  verified: number;
}>;

export type Verified = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  verifiedAt: string;
  riskScore: number;
  riskReasons: readonly RiskReason[];
  roleGiven: boolean;
  country: string | null;
}>;

export type Verification = Readonly<{
  generatedAt: string;
  totals: Readonly<{ total: number; last30Days: number; flagged: number; roleFailed: number }>;
  gates: readonly Gate[];
  recent: readonly Verified[];
}>;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

function parseReason(value: unknown): RiskReason | null {
  if (!isRecord(value) || typeof value.code !== "string") {
    return null;
  }

  return { code: value.code, count: count(value.count) };
}

function parseGate(value: unknown): Gate | null {
  if (!isRecord(value)) {
    return null;
  }

  const verified = count(value.verified);

  if (
    typeof value.id !== "string" ||
    typeof value.channel_id !== "string" ||
    typeof value.role_id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.button_label !== "string" ||
    typeof value.enabled !== "boolean" ||
    typeof value.created_at !== "string" ||
    verified === null
  ) {
    return null;
  }

  return {
    id: value.id,
    channelId: value.channel_id,
    roleId: value.role_id,
    title: value.title,
    buttonLabel: value.button_label,
    enabled: value.enabled,
    createdAt: value.created_at,
    verified,
  };
}

function parseVerified(value: unknown): Verified | null {
  if (!isRecord(value) || !Array.isArray(value.risk_reasons)) {
    return null;
  }

  const reasons = value.risk_reasons.map(parseReason);
  const score = count(value.risk_score);

  if (
    typeof value.member_id !== "string" ||
    typeof value.verified_at !== "string" ||
    typeof value.role_given !== "boolean" ||
    score === null ||
    reasons.some((reason) => reason === null)
  ) {
    return null;
  }

  return {
    memberId: value.member_id,
    name: text(value.name),
    avatar: text(value.avatar),
    verifiedAt: value.verified_at,
    riskScore: score,
    riskReasons: reasons as RiskReason[],
    roleGiven: value.role_given,
    country: text(value.country),
  };
}

/** Anything that does not have the expected shape is refused (null). */
export function parseVerification(value: unknown): Verification | null {
  if (!isRecord(value) || typeof value.generated_at !== "string" || !isRecord(value.totals)) {
    return null;
  }

  const { total, last_30_days: last30Days, flagged, role_failed: roleFailed } = value.totals;
  const totals = { total: count(total), last30Days: count(last30Days), flagged: count(flagged), roleFailed: count(roleFailed) };

  if (!Array.isArray(value.gates) || !Array.isArray(value.recent) || Object.values(totals).some((n) => n === null)) {
    return null;
  }

  const gates = value.gates.map(parseGate);
  const recent = value.recent.map(parseVerified);

  if (gates.some((gate) => gate === null) || recent.some((row) => row === null)) {
    return null;
  }

  return {
    generatedAt: value.generated_at,
    totals: totals as Verification["totals"],
    gates: gates as Gate[],
    recent: recent as Verified[],
  };
}
