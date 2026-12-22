export interface VerificationRecord {
  id: string;
  guildId: string;
  gateId: string | null;
  userId: string;
  ipHash: string;
  fingerprintHash: string;
  userAgent: string;
  country: string | null;
  clientInfo: ReadonlyArray<readonly [key: string, value: string]>;
  proxy: boolean | null;
  riskScore: number;
  riskReasons: readonly string[];
  roleGiven: boolean;
  verifiedAt: string;
  /** The row as the database returned it, for "Copy as JSON". */
  raw: Readonly<Record<string, unknown>>;
}

export interface DevVerifications {
  totals: Readonly<{ records: number; members: number; devices: number; flagged: number }>;
  records: readonly VerificationRecord[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Reasons are stored as `{ code, count }`; anything else is shown as written. */
function reason(value: unknown): string {
  if (isText(value)) return value;
  if (isObject(value) && isText(value.code)) return isCount(value.count) ? `${value.code} ×${value.count}` : value.code;
  return JSON.stringify(value);
}

function record(value: unknown): VerificationRecord | null {
  if (!isObject(value)) return null;
  const { id, guild_id, gate_id, user_id, ip_hash, fingerprint_hash, user_agent, verified_at, risk_score } = value;
  if (!isText(id) || !isText(guild_id) || !isText(user_id) || !isText(ip_hash) || !isText(fingerprint_hash)) return null;
  if (!isText(user_agent) || !isText(verified_at) || !isCount(risk_score)) return null;

  return {
    id,
    guildId: guild_id,
    gateId: isText(gate_id) ? gate_id : null,
    userId: user_id,
    ipHash: ip_hash,
    fingerprintHash: fingerprint_hash,
    userAgent: user_agent,
    country: isText(value.country) ? value.country : null,
    clientInfo: isObject(value.client_info)
      ? Object.entries(value.client_info).map(([key, entry]) => [key, isText(entry) ? entry : JSON.stringify(entry)] as const)
      : [],
    proxy: typeof value.proxy === "boolean" ? value.proxy : null,
    riskScore: risk_score,
    riskReasons: Array.isArray(value.risk_reasons) ? value.risk_reasons.map(reason) : [],
    roleGiven: value.role_given === true,
    verifiedAt: verified_at,
    raw: value,
  };
}

export function parseDevVerifications(value: unknown): DevVerifications | null {
  if (!isObject(value) || !isObject(value.totals) || !Array.isArray(value.records)) return null;
  const { records, members, devices, flagged } = value.totals;
  if (!isCount(records) || !isCount(members) || !isCount(devices) || !isCount(flagged)) return null;

  const rows = value.records.map(record);
  if (rows.includes(null)) return null;

  return { totals: { records, members, devices, flagged }, records: rows as VerificationRecord[] };
}
