import { expect, test } from "bun:test";

import {
  ALERT_THRESHOLD,
  assessRisk,
  GUILD_CAP,
  looksAutomated,
  sanitizeClientInfo,
  type RiskInput,
} from "@/domain/verification/risk-rules.ts";
import type { RiskKind } from "@/domain/verification/verification-types.ts";

const NOW = new Date("2026-12-21T12:00:00Z");
const BROWSER = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

const base = (over: Partial<RiskInput> = {}): RiskInput => ({
  signals: [],
  sharedIpAccounts: 0,
  sharedFingerprintAccounts: 0,
  proxy: null,
  userAgent: BROWSER,
  at: NOW,
  ...over,
});

const fact = (guildId: string, kind: RiskKind, days = 0, viaIp = false) => ({
  signal: { guildId, userId: "u", kind, occurredAt: ago(days) },
  viaIp,
});

test("un membre sans antécédent a un risque nul", () => {
  expect(assessRisk(base())).toEqual({ score: 0, level: "none", reasons: [] });
});

test("un fait récent pèse son poids, un fait ancien décroît de moitié tous les 120 jours", () => {
  expect(assessRisk(base({ signals: [fact("a", "raid")] })).score).toBe(30);
  expect(assessRisk(base({ signals: [fact("a", "raid", 120)] })).score).toBe(15);
  expect(assessRisk(base({ signals: [fact("a", "raid", 1200)] })).score).toBe(0);
});

test("un seul serveur ne peut pas, seul, déclencher l'alerte : son apport est plafonné", () => {
  const flood = (["raid", "nuke", "ban"] as const).map((kind) => fact("a", kind));
  const alone = assessRisk(base({ signals: flood }));

  expect(alone.score).toBe(GUILD_CAP);
  expect(alone.score).toBeLessThan(ALERT_THRESHOLD);
  expect(alone.level).toBe("none");
});

test("des faits sur deux serveurs s'additionnent jusqu'à l'alerte", () => {
  const result = assessRisk(base({ signals: [fact("a", "raid"), fact("b", "raid")] }));

  expect(result.score).toBe(60);
  expect(result.level).toBe("moderate");
  expect(result.reasons).toEqual([{ code: "raid", count: 2 }]);
});

test("un fait porté par un autre compte de la même IP compte moins", () => {
  expect(assessRisk(base({ signals: [fact("a", "nuke", 0, true)] })).score).toBe(27);
});

test("IP et empreinte partagées, proxy et client automatisé s'ajoutent, et le score est borné à 100", () => {
  const result = assessRisk(
    base({
      signals: [fact("a", "nuke"), fact("b", "nuke"), fact("c", "nuke")],
      sharedIpAccounts: 7,
      sharedFingerprintAccounts: 4,
      proxy: true,
      userAgent: "curl/8.0",
    }),
  );

  expect(result.score).toBe(100);
  expect(result.level).toBe("high");
  expect(result.reasons.map((reason) => reason.code)).toEqual(["nuke", "shared_ip", "shared_fingerprint", "proxy", "automation"]);
});

test("trois comptes sur la même IP pèsent 15, six pèsent 30", () => {
  expect(assessRisk(base({ sharedIpAccounts: 2 })).score).toBe(0);
  expect(assessRisk(base({ sharedIpAccounts: 3 })).score).toBe(15);
  expect(assessRisk(base({ sharedIpAccounts: 6 })).score).toBe(30);
});

test("un outil automatisé ou un client muet est repéré, un navigateur ordinaire non", () => {
  expect(looksAutomated(BROWSER)).toBe(false);
  expect(looksAutomated("")).toBe(true);
  expect(looksAutomated("python-requests/2.31")).toBe(true);
  expect(looksAutomated("Mozilla/5.0 HeadlessChrome/120.0")).toBe(true);
});

test("la page ne peut envoyer que les champs prévus, bornés", () => {
  expect(
    sanitizeClientInfo({ timezone: "Europe/Paris", language: "fr-FR", platform: "Linux", screen: "1920x1080x24", cores: 8, secret: "x" }),
  ).toEqual({
    timezone: "Europe/Paris",
    language: "fr-FR",
    platform: "Linux",
    screen: "1920x1080x24",
    cores: 8,
  });
  expect(sanitizeClientInfo("n'importe quoi")).toEqual({ timezone: "", language: "", platform: "", screen: "", cores: 0 });
  expect(sanitizeClientInfo({ screen: "<script>", cores: 9999, timezone: "x".repeat(500) })).toMatchObject({ screen: "", cores: 256 });
});
