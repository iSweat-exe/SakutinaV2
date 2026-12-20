import { expect, test } from "bun:test";

import { countersWith } from "@/domain/activity/counters.ts";
import type { MemberProfile } from "@/domain/members/member-profile.ts";
import { accountCreatedAt, computeTrust } from "@/domain/phaethon/trust-score.ts";

const NOW = new Date("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
/** Identifiant Discord (flocon) d'un compte créé à cette date. */
const snowflake = (createdAt: Date) => ((BigInt(createdAt.getTime()) - 1_420_070_400_000n) << 22n).toString();

const profile = (accountAgeDays: number, tenureDays: number, extra: Partial<MemberProfile> = {}): MemberProfile => ({
  guildId: "g",
  memberId: snowflake(ago(accountAgeDays)),
  firstSeenAt: ago(tenureDays),
  joinedAt: ago(tenureDays),
  leftAt: null,
  lastActiveAt: ago(1),
  avatar: "abc",
  ...extra,
});

test("accountCreatedAt lit la date dans l'identifiant", () => {
  expect(accountCreatedAt(snowflake(ago(100)))?.toISOString()).toBe(ago(100).toISOString());
  expect(accountCreatedAt("not-a-snowflake")).toBeNull();
});

test("un membre ancien, actif et stable est très fiable", () => {
  const result = computeTrust({
    profile: profile(800, 200),
    totals: countersWith({ messages: 400, replies: 20 }),
    identityChanges: 0,
    now: NOW,
  });

  expect(result.score).toBeGreaterThanOrEqual(90);
  expect(result.profile).toBe("talker");
});

test("un compte neuf qui change sans cesse d'identité tombe sous 25", () => {
  const result = computeTrust({
    profile: profile(2, 1, { lastActiveAt: null, avatar: null }),
    totals: countersWith({ joins: 3 }),
    identityChanges: 6,
    now: NOW,
  });

  expect(result.score).toBeLessThan(25);
  expect(result.factors.map((factor) => factor.id)).toEqual(
    expect.arrayContaining(["account-new", "member-new", "identity-unstable", "rejoins", "no-avatar"]),
  );
  expect(result.profile).toBe("newcomer");
});

test("le silence d'un arrivant récent n'est pas pénalisé, celui d'un ancien l'est", () => {
  const quiet = { totals: countersWith({}), identityChanges: 0, now: NOW };

  expect(computeTrust({ ...quiet, profile: profile(400, 4, { lastActiveAt: null }) }).factors.map((f) => f.id)).not.toContain("silent");

  const old = computeTrust({ ...quiet, profile: profile(400, 120, { lastActiveAt: ago(60) }) });
  expect(old.factors.map((f) => f.id)).toEqual(expect.arrayContaining(["silent", "dormant"]));
  expect(old.profile).toBe("ghost");
});

test("le score reste entre 0 et 100", () => {
  const worst = computeTrust({
    profile: profile(1, 0, { lastActiveAt: null, avatar: null }),
    totals: countersWith({ joins: 9 }),
    identityChanges: 50,
    now: NOW,
  });

  expect(worst.score).toBe(0);
});
