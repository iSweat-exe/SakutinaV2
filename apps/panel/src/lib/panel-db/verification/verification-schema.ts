import { parseDirectory, type Directory } from "../tools/tools-schema";

/** Shape of the JSON returned by `panel_verification`, and its validation (no I/O). */
export type RiskReason = Readonly<{ code: string; count: number | null }>;

export type GateStatus = "pending" | "posted" | "failed";

export type Gate = Readonly<{
  id: string;
  channelId: string;
  /** Null when the bot no longer sees the channel or the role (deleted). */
  channelName: string | null;
  roleId: string;
  roleName: string | null;
  roleColor: number;
  status: GateStatus;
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

/** What the create form sends: the bot posts the message within seconds. */
export type GateInput = Readonly<{ title: string; buttonLabel: string; channelId: string; roleId: string }>;

export type Verification = Directory &
  Readonly<{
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
    (value.status !== "pending" && value.status !== "posted" && value.status !== "failed") ||
    count(value.role_color) === null ||
    verified === null
  ) {
    return null;
  }

  return {
    id: value.id,
    channelId: value.channel_id,
    channelName: text(value.channel_name),
    roleId: value.role_id,
    roleName: text(value.role_name),
    roleColor: value.role_color as number,
    status: value.status,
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

/** The form's input, checked before it reaches the database (which checks it again). */
export function validGate(input: GateInput): boolean {
  const ok = (text: string, max: number) => text.trim().length >= 1 && text.trim().length <= max;

  return ok(input.title, 80) && ok(input.buttonLabel, 40) && /^\d{5,25}$/.test(input.channelId) && /^\d{5,25}$/.test(input.roleId);
}

/** Anything that does not have the expected shape is refused (null). */
export function parseVerification(value: unknown): Verification | null {
  if (!isRecord(value) || typeof value.generated_at !== "string" || !isRecord(value.totals)) {
    return null;
  }

  const { total, last_30_days: last30Days, flagged, role_failed: roleFailed } = value.totals;
  const totals = { total: count(total), last30Days: count(last30Days), flagged: count(flagged), roleFailed: count(roleFailed) };

  const directory = parseDirectory(value);

  if (!directory || !Array.isArray(value.gates) || !Array.isArray(value.recent) || Object.values(totals).some((n) => n === null)) {
    return null;
  }

  const gates = value.gates.map(parseGate);
  const recent = value.recent.map(parseVerified);

  if (gates.some((gate) => gate === null) || recent.some((row) => row === null)) {
    return null;
  }

  return {
    ...directory,
    generatedAt: value.generated_at,
    totals: totals as Verification["totals"],
    gates: gates as Gate[],
    recent: recent as Verified[],
  };
}
