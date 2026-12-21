import { expect, test } from "bun:test";

import { hashFingerprint, hashIp, hashToken, newToken, normalizeIp, secretsMatch } from "@/domain/verification/verification-hash.ts";

const INFO = { timezone: "Europe/Paris", language: "fr", platform: "Linux", screen: "1920x1080x24", cores: 8 };

test("l'IP n'est jamais gardée en clair : le haché dépend du sel et ne la contient pas", () => {
  const hash = hashIp("sel-a", "203.0.113.7");

  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  expect(hash).not.toContain("203");
  expect(hashIp("sel-a", "203.0.113.7")).toBe(hash);
  expect(hashIp("sel-b", "203.0.113.7")).not.toBe(hash);
  expect(hashIp("sel-a", "203.0.113.8")).not.toBe(hash);
});

test("une IPv4 mappée en IPv6 et l'IPv4 donnent le même haché ; une IPv6 se ramène à son préfixe /64", () => {
  expect(normalizeIp("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(hashIp("s", "::ffff:203.0.113.7")).toBe(hashIp("s", "203.0.113.7"));
  expect(normalizeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:0db8:0001:0002");
  expect(hashIp("s", "2001:db8:1:2::1")).toBe(hashIp("s", "2001:db8:1:2:ffff::9"));
  expect(hashIp("s", "2001:db8:1:3::1")).not.toBe(hashIp("s", "2001:db8:1:2::1"));
});

test("l'empreinte change avec le navigateur et avec ce qu'il déclare", () => {
  const base = hashFingerprint("s", "UA-1", INFO);

  expect(hashFingerprint("s", "UA-1", INFO)).toBe(base);
  expect(hashFingerprint("s", "UA-2", INFO)).not.toBe(base);
  expect(hashFingerprint("s", "UA-1", { ...INFO, cores: 4 })).not.toBe(base);
});

test("un jeton est aléatoire, et seule son empreinte sert à le retrouver", () => {
  const a = newToken();

  expect(a.length).toBeGreaterThanOrEqual(43);
  expect(newToken()).not.toBe(a);
  expect(hashToken(a)).toMatch(/^[0-9a-f]{64}$/);
  expect(hashToken(a)).not.toContain(a);
});

test("le secret partagé se compare sans fuite et refuse l'absence", () => {
  expect(secretsMatch("abc", "abc")).toBe(true);
  expect(secretsMatch("abc", "abd")).toBe(false);
  expect(secretsMatch("abc", null)).toBe(false);
  expect(secretsMatch("abc", "")).toBe(false);
});
