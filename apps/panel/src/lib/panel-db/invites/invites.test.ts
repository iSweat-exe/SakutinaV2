import { expect, test } from "bun:test";
import { parseInvites } from "./invites-schema";

const valid = {
  generated_at: "2026-12-11T10:00:00Z",
  totals: { joined: 3, present: 2, inviters: 1, unattributed: 0 },
  inviters: [{ member_id: "1", name: "Mika", avatar: null, joined: 3, present: 2, left: 1 }],
};

test("parseInvites accepts the shape of the SQL function", () => {
  expect(parseInvites(valid)?.inviters[0]).toEqual({ memberId: "1", name: "Mika", avatar: null, joined: 3, present: 2, left: 1 });
});

test("parseInvites refuses anything else", () => {
  expect(parseInvites(null)).toBeNull();
  expect(parseInvites({ ...valid, totals: { joined: -1 } })).toBeNull();
  expect(parseInvites({ ...valid, inviters: [{ member_id: "1" }] })).toBeNull();
  expect(parseInvites({ ...valid, inviters: "x" })).toBeNull();
});
