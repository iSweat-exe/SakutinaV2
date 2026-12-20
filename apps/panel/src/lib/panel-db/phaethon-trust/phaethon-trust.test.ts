import { expect, test } from "bun:test";
import { parsePhaethonTrust } from "./phaethon-trust-schema";

const member = {
  member_id: "1",
  name: "Ada",
  avatar: null,
  score: 12,
  profile: "chameleon",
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
