import { expect, test } from "bun:test";
import { parseVerification, validGate } from "./verification-schema";

const gate = {
  id: "9b1d2c3e-0000-4000-8000-000000000001",
  channel_id: "100000000000000001",
  channel_name: "verify-here",
  role_id: "100000000000000002",
  role_name: "Verified",
  role_color: 5763719,
  status: "posted",
  title: "Vérification",
  button_label: "Vérifier",
  enabled: true,
  created_at: "2026-12-20T10:00:00+00:00",
  verified: 3,
};
const verified = {
  member_id: "200000000000000001",
  name: "Aya",
  avatar: null,
  verified_at: "2026-12-21T09:00:00+00:00",
  risk_score: 55,
  risk_reasons: [{ code: "raid", count: 2 }, { code: "proxy" }],
  role_given: true,
  country: "FR",
};
const response = {
  generated_at: "2026-12-21T10:00:00+00:00",
  totals: { total: 3, last_30_days: 3, flagged: 1, role_failed: 0 },
  gates: [gate],
  recent: [verified],
  text_channels: [{ id: "100000000000000001", name: "verify-here", category: null }],
  roles: [{ id: "100000000000000002", name: "Verified", color: 5763719, assignable: true }],
  categories: [],
};

test("parseVerification accepte la forme de la fonction SQL", () => {
  const parsed = parseVerification(response);

  expect(parsed?.totals).toEqual({ total: 3, last30Days: 3, flagged: 1, roleFailed: 0 });
  expect(parsed?.gates[0]).toMatchObject({
    title: "Vérification",
    enabled: true,
    verified: 3,
    roleName: "Verified",
    channelName: "verify-here",
    status: "posted",
  });
  expect(parsed?.roles[0]).toMatchObject({ name: "Verified", assignable: true });
  expect(parsed?.channels[0]).toMatchObject({ name: "verify-here" });
  expect(parsed?.recent[0]).toMatchObject({ memberId: "200000000000000001", riskScore: 55, country: "FR" });
  expect(parsed?.recent[0]?.riskReasons).toEqual([
    { code: "raid", count: 2 },
    { code: "proxy", count: null },
  ]);
});

test("parseVerification refuse ce qui n'a pas la forme attendue", () => {
  expect(parseVerification(null)).toBeNull();
  expect(parseVerification({})).toBeNull();
  expect(parseVerification({ ...response, generated_at: 1 })).toBeNull();
  expect(parseVerification({ ...response, totals: { ...response.totals, total: -1 } })).toBeNull();
  expect(parseVerification({ ...response, gates: [{ ...gate, enabled: "oui" }] })).toBeNull();
  expect(parseVerification({ ...response, recent: [{ ...verified, risk_reasons: "x" }] })).toBeNull();
  expect(parseVerification({ ...response, recent: [{ ...verified, risk_score: 1.5 }] })).toBeNull();
  expect(parseVerification({ ...response, gates: [{ ...gate, status: "weird" }] })).toBeNull();
  expect(parseVerification({ ...response, roles: "x" })).toBeNull();
});

test("la page n'expose ni adresse IP, ni user-agent, ni empreinte", () => {
  const keys = Object.keys(verified).join(" ");

  expect(keys).not.toMatch(/ip|agent|fingerprint|hash/);
  expect(JSON.stringify(parseVerification(response))).not.toMatch(/ip_hash|user_agent|fingerprint/);
});

test("un portail dont le rôle ou le salon a disparu reste affichable", () => {
  const parsed = parseVerification({ ...response, gates: [{ ...gate, role_name: null, channel_name: null }] });

  expect(parsed?.gates[0]).toMatchObject({ roleName: null, channelName: null });
});

test("validGate refuse un texte vide ou trop long et un identifiant qui n'en est pas un", () => {
  const ok = { title: "Vérification", buttonLabel: "Verify", channelId: "100000000000000001", roleId: "100000000000000002" };

  expect(validGate(ok)).toBe(true);
  expect(validGate({ ...ok, title: "  " })).toBe(false);
  expect(validGate({ ...ok, title: "x".repeat(81) })).toBe(false);
  expect(validGate({ ...ok, buttonLabel: "x".repeat(41) })).toBe(false);
  expect(validGate({ ...ok, channelId: "abc" })).toBe(false);
  expect(validGate({ ...ok, roleId: "" })).toBe(false);
});
