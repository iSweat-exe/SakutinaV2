import { expect, test } from "bun:test";

import { MemoryInviteStore } from "@/database/in-memory/memory-invite-store.ts";
import { InviteService } from "@/domain/invites/invite-service.ts";

const at = new Date("2026-12-01T00:00:00Z");

function setup() {
  return new InviteService(new MemoryInviteStore());
}

test("chaque arrivée compte pour son inviteur ; un départ le fait passer de « présent » à « reparti »", async () => {
  const service = setup();

  await service.recordJoin("g", "a", "boss", "x", at);
  await service.recordJoin("g", "b", "boss", "x", at);
  await service.recordLeave("g", "b", at);

  expect(await service.stats("g", "boss")).toEqual({ inviterId: "boss", joined: 2, left: 1, present: 1 });
});

test("un membre qui revient ne compte pas deux fois, même par un autre inviteur", async () => {
  const service = setup();

  await service.recordJoin("g", "a", "boss", "x", at);
  await service.recordLeave("g", "a", at);
  await service.recordJoin("g", "a", "boss", "x", at);
  expect(await service.stats("g", "boss")).toMatchObject({ joined: 1, left: 0, present: 1 });

  await service.recordJoin("g", "a", "other", "y", at);
  expect(await service.stats("g", "boss")).toMatchObject({ joined: 0 });
  expect(await service.stats("g", "other")).toMatchObject({ joined: 1 });
});

test("les serveurs sont isolés et le classement met les membres encore présents d'abord", async () => {
  const service = setup();

  await service.recordJoin("g", "a", "p1", null, at);
  await service.recordJoin("g", "b", "p1", null, at);
  await service.recordLeave("g", "a", at);
  await service.recordJoin("g", "c", "p2", null, at);
  await service.recordJoin("g", "d", "p2", null, at);
  await service.recordJoin("h", "e", "p3", null, at);
  await service.recordJoin("g", "f", null, null, at);

  expect((await service.top("g", 10)).map((row) => row.inviterId)).toEqual(["p2", "p1"]);
  expect((await service.top("g", 1)).map((row) => row.inviterId)).toEqual(["p2"]);
});

test("« oublier » retire le membre des arrivées et son nom des invitations qu'il a faites", async () => {
  const service = setup();

  await service.recordJoin("g", "a", "boss", null, at);
  await service.recordJoin("g", "boss", "x", null, at);
  await service.forget("g", "boss");

  expect(await service.stats("g", "boss")).toMatchObject({ joined: 0 });
  expect(await service.stats("g", "x")).toMatchObject({ joined: 0 });
});

test("on sait qui a invité qui, et les derniers invités avec leur état", async () => {
  const service = setup();

  await service.recordJoin("g", "a", "boss", null, new Date("2026-12-01T00:00:00Z"));
  await service.recordJoin("g", "b", "boss", null, new Date("2026-12-02T00:00:00Z"));
  await service.recordLeave("g", "a", at);

  expect(await service.inviterOf("g", "a")).toBe("boss");
  expect(await service.inviterOf("g", "boss")).toBeNull();
  expect((await service.invitedBy("g", "boss", 5)).map((row) => [row.memberId, row.present])).toEqual([
    ["b", true],
    ["a", false],
  ]);
});
