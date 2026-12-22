import { expect, test } from "bun:test";
import { parseDevVerifications } from "./verifications-schema";

const row = {
  id: "1",
  guild_id: "g",
  gate_id: null,
  user_id: "u",
  ip_hash: "ip",
  fingerprint_hash: "fp",
  user_agent: "ua",
  country: "FR",
  client_info: { cores: 8 },
  proxy: null,
  risk_score: 45,
  risk_reasons: [{ code: "raid", count: 2 }],
  role_given: true,
  verified_at: "2026-12-21T19:21:08+00:00",
};
const totals = { records: 1, members: 1, devices: 1, flagged: 1 };

test("reads a record and refuses a malformed one", () => {
  const parsed = parseDevVerifications({ totals, records: [row] });
  expect(parsed?.records[0]?.riskReasons).toEqual(["raid ×2"]);
  expect(parsed?.records[0]?.clientInfo).toEqual([["cores", "8"]]);
  expect(parseDevVerifications({ totals, records: [{ ...row, ip_hash: 1 }] })).toBeNull();
});
