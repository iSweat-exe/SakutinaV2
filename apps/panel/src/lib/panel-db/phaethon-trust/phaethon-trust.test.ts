import { expect, test } from "bun:test";
import { parsePhaethonTrust } from "./phaethon-trust-schema";

const member = {
  member_id: "1",
  name: "Ada",
  avatar: null,
  score: 12,
  profile: "chameleon",
  secondary: "pillar",
  confidence: 88,
  traits: { activity: 0.4, stability: 2, bogus: 1 },
  factors: [
    { id: "identity-unstable", points: -20 },
    { id: "made-up", points: 5 },
  ],
  joined_at: "2026-12-01T00:00:00Z",
  last_active_at: null,
};

test("parsePhaethonTrust accepte la forme de la fonction SQL et écarte les facteurs inconnus", () => {
  const parsed = parsePhaethonTrust({ generated_at: "2026-12-20T10:00:00Z", below: 25, total: 1, members: [member] });

  expect(parsed?.total).toBe(1);
  expect(parsed?.members[0]?.factors).toEqual([{ id: "identity-unstable", points: -20 }]);
  expect(parsed?.members[0]?.lastActiveAt).toBeNull();
});

test("parsePhaethonTrust refuse ce qui n'a pas la forme attendue", () => {
  expect(parsePhaethonTrust(null)).toBeNull();
  expect(parsePhaethonTrust({ generated_at: "x", below: 25, total: 0 })).toBeNull();
  expect(parsePhaethonTrust({ generated_at: "x", below: 25, total: 1, members: [{ ...member, profile: "boss" }] })).toBeNull();
});

test("parseMemberHistory accepte la forme de la fonction SQL et refuse le reste", async () => {
  const { parseMemberHistory } = await import("./phaethon-trust-schema");
  const parsed = parseMemberHistory({
    identity: [{ kind: "nickname", old: "a", new: null, at: "2026-12-01T00:00:00Z" }],
    avatars: [{ hash: "h", at: "2026-12-01T00:00:00Z", image: "AAEC" }],
  });

  expect(parsed?.identity[0]).toEqual({ kind: "nickname", oldValue: "a", newValue: null, at: "2026-12-01T00:00:00Z" });
  expect(parsed?.avatars).toHaveLength(1);
  expect(parseMemberHistory({ identity: [{ kind: 1 }], avatars: [] })).toBeNull();
  expect(parseMemberHistory(null)).toBeNull();
});

test("les traits sont bornés, le second profil et la confiance sont lus", () => {
  const parsed = parsePhaethonTrust({ generated_at: "x", below: 25, total: 1, members: [member] });

  expect(parsed?.members[0]?.secondary).toBe("pillar");
  expect(parsed?.members[0]?.confidence).toBe(88);
  expect(parsed?.members[0]?.traits.stability).toBe(1);
  expect(parsed?.members[0]?.traits.voice).toBe(0);
});

test("parseProfileMix accepte la forme de la fonction SQL et refuse le reste", async () => {
  const { parseProfileMix } = await import("./phaethon-trust-schema");
  const parsed = parseProfileMix({ generated_at: "x", counts: [{ profile: "pillar", count: 3 }], members: [member] });

  expect(parsed?.counts).toEqual([{ profile: "pillar", count: 3 }]);
  expect(parseProfileMix({ generated_at: "x", counts: [{ profile: "boss", count: 3 }], members: [] })).toBeNull();
  expect(parseProfileMix({ generated_at: "x", counts: [], members: [{ ...member, score: "a" }] })).toBeNull();
});
